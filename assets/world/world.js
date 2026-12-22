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
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = (a, b, k) => a + (b - a) * k;
const ease = k => k * k * (3 - 2 * k);
const damp = (a, b, rate, dt) => still ? b : mix(a, b, 1 - Math.exp(-rate * dt));
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; // the same scatter on every visit

const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
const scene = new T.Scene(), camera = new T.PerspectiveCamera(26, 1, 1, 260), GAP = 64;
const env = new T.PMREMGenerator(renderer); scene.environment = env.fromScene(new T.RoomEnvironment(), 0.04).texture; env.dispose();
scene.fog = new T.Fog(0xffffff, 40, 90);

/* ------------------------------------------------------------------ colour: one set of Color objects, swapped by theme */
const themes = {
  light: { page: '#eef0f3', block: '#fbfcfe', plate: '#c9cfdb', grey: '#aeb6c4', line: '#8f97a6', accent: '#1f2de6', amber: '#e08a00', sun: 1.75, sky: 0.62, env: 0.2 },
  dark: { page: '#0f1114', block: '#dfe3ec', plate: '#262b34', grey: '#4d5563', line: '#58606e', accent: '#3d4dff', amber: '#ffab2e', sun: 1.6, sky: 0.4, env: 0.18 },
};
const C = Object.fromEntries(['page', 'block', 'plate', 'grey', 'line', 'accent', 'amber'].map(k => [k, new T.Color()]));
const sun = new T.DirectionalLight(0xffffff, 1), sky = new T.HemisphereLight(0xffffff, 0xb9c2d4, 1);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.04; sun.shadow.radius = 5;
Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 90 }); sun.shadow.camera.updateProjectionMatrix();
scene.add(sun, sun.target, sky);

const mats = {};
const mat = key => mats[key] ??= new T.MeshStandardMaterial({ color: C[key], roughness: 0.5 });
const painters = []; // run after a theme change
function theme() {
  const t = themes[html.dataset.theme === 'dark' ? 'dark' : 'light'];
  for (const k in C) C[k].set(t[k]);
  for (const k in mats) mats[k].color.copy(C[k]);
  scene.fog.color.copy(C.page);
  sun.intensity = t.sun; sky.intensity = t.sky; scene.environmentIntensity = t.env;
  painters.forEach(f => f());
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
  const m = put(parent, geo, new T.MeshStandardMaterial({ roughness: 0.45 }), x, y, z);
  m.userData = { on: 0, glow: 0, from, y }; lit.push(m); return m;
};
const textures = [];
const decal = (parent, w, d, y, draw, px = 256) => {
  const c = document.createElement('canvas'); c.width = px; c.height = Math.round(px * d / w);
  const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8;
  const m = new T.Mesh(new T.PlaneGeometry(w, d), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = y + 0.012; parent.add(m);
  m.userData.redraw = () => { const g = c.getContext('2d'); g.clearRect(0, 0, c.width, c.height); draw(g, c.width, c.height); tex.needsUpdate = true; dirty = true; };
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
  const el = document.createElement('span'); el.className = key ? 'tag tag--key' : 'tag'; el.textContent = text; labelBox.append(el);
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
    const o = { m, w, h, d, r: Math.min(w, d) / 2, tall: h, home: m.position.clone().setY(m.position.y + h / 2), c: null, v: V(0, 0, 0), spin: V(0, 0, 0), flat: m.quaternion.clone(), then: 'home', time: 0.8, state: 'home', age: 0, ...m.userData.toy }; // tall: its height as it lies now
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
    grab(m) { held = m.userData.body; wake(held); held.state = 'held'; camera.getWorldDirection(face); from.copy(held.c); off.set(0, 0, 0); off.subVectors(held.c, reach(aim)); },
    drop() { if (!held) return null; const to = reach(V(0, 0, 0)).add(off); held.state = 'loose'; held.flung = true; held.age = 0; held.v.clampLength(0, 24); roll(held); held = null; return to; }, // returns where the mouse was pulling it: ahead of the block in a quick flick,
    hop(m) { const o = m.userData.body; wake(o); if (o.state === 'home') return; o.state = 'loose'; o.v.set(rnd() * 3 - 1.5, 7, rnd() * 3 - 1.5); roll(o); },
    move(dt) {
      const steps = Math.min(6, Math.ceil(dt / 0.017)), q = dt / steps;
      for (let n = 0; n < steps; n++) for (const o of bodies) {
        if (o.state === 'home' || o.state === 'slot') continue; const z0 = o.c.z;
        if (o === held) {
          reach(aim).add(off); const low = ground(aim.x, aim.z) + o.tall / 2; if (aim.y < low) { const { origin: a, direction: b } = ray.ray, k = (low - a.y) / b.y; if (k > 0) aim.copy(b).multiplyScalar(k).add(a); }
          axis.copy(o.c); o.c.lerp(aim, 1 - Math.exp(-22 * q)); axis.subVectors(o.c, axis).divideScalar(q); o.v.lerp(axis, 1 - Math.exp(-16 * q)); o.m.quaternion.slerp(o.lie ? upright : o.flat, 1 - Math.exp(-8 * q)); if (o.lie) o.tall = o.h; bump?.(o, z0);
        } else if (o.state === 'back') {
          o.age += q; if (o.age < 0) continue; const k = ease(clamp(o.age / o.time)); if (o.way) o.way(o, k); else { o.c.lerpVectors(o.v, o.home, k); o.c.y += Math.sin(Math.PI * k) * 1.6; } o.m.quaternion.slerp(o.flat, 1 - Math.exp(-9 * q));
          if (k === 1) { o.state = o.then; o.c.copy(o.home); o.m.quaternion.copy(o.flat); o.v.set(0, 0, 0); if (o.lie) o.tall = o.then === 'slot' ? o.h : o.d; }
          continue;
        } else {
          o.age += q; o.v.y -= 24 * q; o.c.addScaledVector(o.v, q);
          const turn = o.spin.length(); if (turn > 0.01) o.m.rotateOnWorldAxis(axis.copy(o.spin).divideScalar(turn), turn * q);
          o.m.updateMatrix(); const e = o.m.matrix.elements, half = (Math.abs(e[1]) * o.w + Math.abs(e[5]) * o.h + Math.abs(e[9]) * o.d) / 2, low = ground(o.c.x, o.c.z) + half; if (o.lie) o.tall = half * 2;
          if (o.c.y < low) { o.c.y = low; o.v.y = o.v.y < -1.5 ? o.v.y * -0.42 : 0; const f = Math.exp(-3.2 * q); o.v.x *= f; o.v.z *= f; roll(o); }
          const pace = Math.hypot(o.v.x, o.v.z), on = o.v.y === 0 || o.c.y < low + 0.05 || o.on; o.on = false;
          if (on && pace < 2.5) { o.spin.set(0, 0, 0); o.m.quaternion.slerp(o.lie ? lying(o) : o.flat, 1 - Math.exp(-9 * q)); }
          bump?.(o, z0); if (o.state !== 'loose') continue;
          if (o.lie) { if (on && pace < 0.3 && o.age > 0.5 && Math.abs(e[9]) > 0.995) { o.state = 'home'; o.flung = false; o.home.copy(o.c); o.v.set(0, 0, 0); continue; } } // a card stays where it lands
          else if (o.age > 4) { stir(o); o.state = 'back'; o.age = 0; o.v.copy(o.c); continue; }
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
    word(m, code, 0.7, 0.42, 0.86, () => m.userData.on ? '#ffffff' : '#0b0c0e', 0.78);
    m.userData.name = name; m.userData.click = () => send(m); services.push(m); s.picks.push(m);
    label(s, name, () => tmp.copy(m.position).setY(m.position.y + 1.6), { key: true, show: () => hovered === m || (m.userData.on && !(hovered && hovered.userData.name)) });
  }
  const db = [0, 1, 2].map(i => block(g, new T.CylinderGeometry(1.15, 1.15, 0.56, 48).translate(0, 0.28, 0), 7.6, i * 0.64, 0));
  logo(db[2], 'postgres', 1.15, 0.56);
  wire(g, -7.65, -5.85); wire(g, -3.95, -2.35); wire(g, 4.95, 6.45);
  const above = (m, y) => () => tmp.copy(m.position).setY(m.position.y + y);
  label(s, 'Next.js', above(next, 1.7)); label(s, 'API Gateway', above(gate, 1.7)); label(s, 'PostgreSQL', above(db[2], 1.62));
  /* loose blocks in the free corners, one small stack among them; u is to the right on the screen, v towards the reader. A small screen has no room for them */
  const extra = innerWidth < 1024 ? [] : [[-13, 1, 1.05, 'accent'], [-11.4, -1.4, 0.6], [-10.4, 0.3, 0.75, 'grey'], [-14.6, 3.2, 0.55], [-8.6, -2.6, 0.5, 'accent'], [9.6, 2.6, 0.95], [10.6, 2.6, 0.95, 'grey'], [10.1, 2.6, 0.95, 'accent', 0.95], [12.8, 1, 0.6], [12.2, -1.2, 0.8, 'accent'], [7.4, 1.6, 0.5, 'grey'], [14.4, 2.4, 0.5]]
    .map(([u, v, size, from, y = 0]) => { const m = block(g, box(size, size, size, 0.1 * size + 0.03), 0.91 * u - 0.41 * v, y, 0.41 * u + 0.91 * v, from); m.rotation.y = 0; return m; });
  const play = toys([next, gate, ...g.children.filter(m => m.geometry === capGeo), ...db, ...extra], (x, z) => Math.abs(x - 1.3) < 3.65 && Math.abs(z) < 2.25 ? 0.32 : 0);
  if (!still) s.picks = lit.filter(m => m.userData.body && m.parent === g); s.grab = play.grab; s.drop = play.drop; s.hop = play.hop;
  const pulse = put(g, box(0.26, 0.26, 0.26, 0.05), mat('accent')); pulse.visible = false;

  const nextService = (services, sent) => services[sent % services.length];

  let sent = 0, picked = null, route = [], at = 0, clock = 0;
  const light = (o, v) => [o].flat().forEach(m => { m.userData.on = v; m.children.forEach(c => c.userData.redraw?.()); });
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
  put(g, box(0.7, 0.6, 3.7, 0.12), mat('accent'), -1, 3.5, 0);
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
  const crash = () => {
    s.hit = true; wave(-9.4, 0); set(ball, V(-10.3, 0.46, 0), upright, 'loose'); ball.home.set(8, 0.45, 4.6); ball.age = 1.5; ball.v.set(17, 3, 1.5); play.roll(ball);
    for (const o of cards) { o.state = 'loose'; o.age = 0; o.flung = false; o.m.userData.glow = 0.8; o.v.set(1 + rnd() * 6.5, 3 + rnd() * 6.5, o.c.z * 1.5 + rnd() * 9 - 4.5); o.spin.set(rnd() * 16 - 8, rnd() * 16 - 8, rnd() * 16 - 8); }
  };
  const stack = now => { s.hit = approved = false; run = null; set(ball, V(0, 0, 400), upright, 'slot'); for (const o of cards) { o.want = false; if (now) set(o, o.stack, o.lean, 'home'); else play.send(o, o.stack, o.lean, 'home', 0, 0.6); } };
  const up = (o, wait) => { if (o.state === 'slot' || o.state === 'held' || (o.state === 'back' && o.then === 'slot')) return; if (o.state === 'home' && o.c.x < -1.5) { o.spot.copy(o.c); o.rest.copy(o.m.quaternion); } play.send(o, seat(o.slot), upright, 'slot', wait, 1.1); };
  s.enter = (p, coming) => {
    stack(true); if (coming) return;
    crash(); if (!still) for (let n = 0; n < 150; n++) play.move(0.017);
    set(ball, V(8, 0.45, 4.6), upright, 'home'); approved = p > 0.74;
    for (const o of cards) { o.want = still || p > o.after; if (o.want) set(o, seat(o.slot), upright, 'slot'); if (still) Object.assign(o.m.userData, { from: 'block', on: +(PICTURES[0][4 - Math.floor(o.slot / 8)][o.slot % 8] === 'X') }); } play.move(0.001);
  };
  s.arrive = x => { if (!s.hit && x > -10.3) crash(); else if (s.hit && x < -12.5) stack(false); };
  ok.userData.click = () => { if (still) return; if (!s.hit) crash(); run ??= 0; press = 1; [...cards].sort((a, b) => a.slot - b.slot).forEach((o, i) => up(o, 0.2 + i * 0.03)); };
  /* a click or a tap: a card on the floor flies to the wall, a card on the wall drops, the cube flies at the wall */
  s.hop = m => {
    const o = m.userData.body; if (o.lie) { if (o.state === 'slot') { play.wake(o); o.v.set(rnd() * 2 - 1, 3, 4); o.spin.set(-5, 0, 2); } else up(o, 0); return; }
    const goals = cards.filter(c => c.state === 'slot'), goal = goals.length ? goals[Math.floor(rnd() * goals.length)].c : V(7.6, 2.4, 0); play.wake(o); o.state = 'loose'; fling(o, goal.x, goal.y, Math.max(0.32, Math.abs(goal.x - o.c.x) / 22));
  };
  const fling = (o, x, y, T) => { o.v.set((x - o.c.x) / T, (y - o.c.y) / T + 12 * T, (-0.5 - o.c.z) / T); play.roll(o); }; // lands on that point of the wall after T seconds
  /* the mouse moves on a flat screen, so a throw is aimed for you: it goes to the part of the wall the block is heading for on the screen */
  let held = null; s.grab = m => { held = m.userData.body; play.grab(m); };
  s.drop = () => {
    const to = play.drop(), o = held; if (!to) return; const speed = Math.max(o.v.length(), to.distanceTo(o.c) * 10); if (o.c.z < 0 || (speed < 4 && !(o.lie && o.c.y > 1))) return;
    const eye = camera.position, ex = eye.x - g.position.x, ax = to.x + o.v.x * 0.1, ay = to.y + o.v.y * 0.1, az = to.z + o.v.z * 0.1, k = (-0.5 - eye.z) / (az - eye.z), x = ex + (ax - ex) * k, y = eye.y + (ay - eye.y) * k;
    if (x > 1 && x < 14.2 && y > 0.2) fling(o, clamp(x, 2.8, 12.4), clamp(y, 0.5, 4.5), clamp(9 / speed, 0.2, 0.45));
  }; s.picks = still ? [] : [ok, cube, ...tables];
  label(s, mouse && !still ? 'Legacy tables: grab one and throw it' : 'Legacy tables', V(-6.6, 3.4, 0), { show: p => p < 0.55 && s.hit && run === null }); label(s, 'LangGraph pipeline', V(-1, 4.9, 0));
  label(s, 'Approve the mapping', V(1.1, 1.6, 3.1), { key: true }); const total = label(s, '40-table schema', V(7.6, 5.6, -0.6), { show: p => p > 0.3 || run !== null });
  if (!still) label(s, mouse ? 'Throw me at the wall' : 'Tap me', () => tmp.copy(ball.c).setY(ball.c.y + 1.1), { key: true, show: p => (p > 0.8 || run !== null) && count > 11 && ball.state === 'home' });
  s.view = q => { const p = Math.max(q, run === null ? 0 : ease(run)); return { x: mix(-4.8, 4.6, ease(p)), y: 2, z: 0, az: mix(-30, -12, p), el: mix(26, 17, p), w: mix(14.6, 17.6, ease(p)), h: 8.2 }; };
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
  };
  return s;
}

/* 3. the hospital platform as an exploded view: every service straight above its own schema */
function layers() {
  const s = newSet(), g = s.group, N = 14;
  const spot = i => [(i % 5 - 2) * 1.5, (Math.floor(i / 5) - 1) * 1.5];
  const slab = box(8.4, 0.32, 5.2, 0.1), layer = () => { const l = new T.Group(); g.add(l); return l; };
  const tf = layer(), pg = layer(), svc = layer(), api = layer(), web = layer();
  put(tf, box(9.6, 0.24, 6.4, 0.1), mat('grey')); logo(tf, 'terraform', 1, 0.24).position.set(4, 0.26, 2.4);
  put(pg, slab, mat('plate')); put(svc, slab, mat('plate'));
  const capGeo = box(1.15, 0.8, 1.15, 0.13, 0.86), tileGeo = box(1.15, 0.2, 1.15, 0.06);
  for (let i = 0; i < N; i++) { const [x, z] = spot(i); const cap = block(svc, capGeo, x, 0.32, z); logo(cap, 'nestjs', 0.5, 0.8); put(pg, tileGeo, mat('accent'), x, 0.32, z); s.picks.push(cap); }
  label(s, 'One service, one schema', () => tmp.set(hovered.position.x, svc.position.y + 1.9, hovered.position.z), { key: true, show: () => s.picks.includes(hovered) });
  const pad = box(1.9, 0.7, 1.9, 0.12), cube = (l, icon, x) => { const m = block(l, pad, x, 0, 0); logo(m, icon, 1.05, 0.7); return m; };
  const front = [cube(api, 'aws-api-gateway', 0), cube(web, 'nextjs', 0)]; cube(svc, 'aws-s3', 6.2); cube(svc, 'zoom', -6.2);
  put(svc, new T.BoxGeometry(14, 0.05, 0.05), mat('line'), 0, 0.16, 0);
  const rods = many(g, new T.CylinderGeometry(0.03, 0.03, 1, 8).translate(0, 0.5, 0), N + 2, mat('line')), drops = many(g, box(0.2, 0.2, 0.2, 0.04), N, mat('accent'));
  const tag = (text, l, x, y) => label(s, text, () => tmp.set(x, l.position.y + y, 0), { show: p => p > 0.22 });
  tag('Next.js', web, 2.6, 0.5); tag('API Gateway, VPC Link', api, 3.4, 0.5); tag('S3', svc, 6.2, 1.5); tag('Zoom SDK', svc, -6.2, 1.5);
  tag('A schema per service', pg, 0, -0.45); tag('Terraform', tf, 0, -0.5);
  s.view = p => { const e = ease(clamp(p * 1.4)); return { x: 0, y: mix(2.2, 5.6, e), z: 0, az: mix(-38, 24, p), el: mix(30, 20, p), w: 15.6, h: mix(9, 15, e) }; };
  s.update = ({ p, t, dt }) => {
    front.forEach(m => { m.userData.on = +(s.step === 1); });
    s.picks.forEach((m, i) => { const up = hovered === m || (s.step === 2 && Math.sin(t * 3 - i * 0.55) > 0.2); m.userData.on = +up; m.position.y = damp(m.position.y, up ? 0.7 : 0.32, 12, dt); });
    const gap = mix(0.12, 2.3, ease(clamp(p * 1.4)));
    pg.position.y = 0.24 + gap * 0.6; svc.position.y = pg.position.y + 0.52 + gap; api.position.y = svc.position.y + 1.2 + gap * 0.8; web.position.y = api.position.y + 0.75 + gap * 0.6;
    const y0 = pg.position.y + 0.5, h = Math.max(0.01, svc.position.y - y0);
    for (let i = 0; i < N; i++) { const [x, z] = spot(i); place(rods, i, x, y0, z, { sy: h }); place(drops, i, x, y0 + h * (1 - (t * 0.45 + i * 0.37) % 1), z, { sx: gap > 0.6 ? 1 : 0.001, sy: gap > 0.6 ? 1 : 0.001, sz: gap > 0.6 ? 1 : 0.001 }); }
    place(rods, N, 0, svc.position.y + 0.3, 0, { sy: api.position.y - svc.position.y - 0.3 }); place(rods, N + 1, 0, api.position.y + 0.7, 0, { sy: Math.max(0.01, web.position.y - api.position.y - 0.7) });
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
  const s = newSet(), g = s.group, N = 300, HALF = 16, ROADS = 9;
  const pads = many(g, box(2.9, 0.08, 2.9, 0.03), 64, mat('plate')), homes = many(g, new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), 256, mat('block'));
  const lots = Array.from({ length: 256 }, () => ({ w: 0.7 + rnd() * 0.5, d: 0.7 + rnd() * 0.5, h: 0.25 + rnd() ** 3 * 1.9, at: rnd() * 0.5 }));
  for (let i = 0; i < 64; i++) place(pads, i, (i % 8) * 4 - 14, 0, Math.floor(i / 8) * 4 - 14);
  const truck = truckParts(), cars = many(g, truck.cargo, N), cabs = many(g, truck.cab, N, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }));
  const park = (i, x, z, ry, size = 1) => { const o = { ry, sx: size, sy: size, sz: size }; place(cars, i, x, 0.01, z, o); place(cabs, i, x, 0.01, z, o); };
  const fleet = Array.from({ length: N }, (_, i) => {
    const kind = i === 0 ? 'amber' : rnd() < 0.8 ? 'accent' : rnd() < 0.3 ? 'amber' : 'grey', dir = rnd() < 0.5 ? 1 : -1;
    return { kind, dir, along: rnd() < 0.5, road: Math.floor(rnd() * ROADS) * 4 - HALF, at: rnd() * HALF * 2, speed: kind === 'accent' ? 0.7 + rnd() * 0.9 : 0, side: dir * (kind === 'accent' ? 0.17 : 0.42) };
  });
  Object.assign(fleet[0], { along: true, road: 4, dir: 1, at: HALF + 1, side: 0.42 });
  const lanes = new Map(); // one lane, one speed and even gaps, so no truck drives through the one in front; parked ones keep off the crossings
  for (const c of fleet) { if (c === fleet[0]) continue; const moving = c.kind === 'accent', id = [c.along, c.road, c.dir, moving].join(); if (!lanes.has(id)) lanes.set(id, []); lanes.get(id).push(c); }
  for (const lane of lanes.values()) lane.forEach((c, j) => {
    if (c.speed) { c.speed = lane[0].speed; c.at = (j + rnd() * 0.45) * HALF * 2 / lane.length; }
    else { let slot = (j * 3 + 2) % 16; if (slot === 8 && c.along && c.road === 4 && c.dir === 1) slot = 9; /* truck 118 stands there */ c.at = Math.floor(slot / 2) * 4 + (slot % 2 ? 2.7 : 1.3); }
  });
  painters.push(() => { fleet.forEach((c, i) => cars.setColorAt(i, C[c.kind])); cars.instanceColor.needsUpdate = true; });
  const says = { accent: 'moving', amber: 'idle, ignition on', grey: 'parked' }, first = 'Truck 118: idle 4 min, ignition on';
  fleet.forEach((c, i) => { c.x = c.z = 0; c.userData = { says: i ? `Truck ${i < 118 ? i : i + 1}: ${says[c.kind]}` : first }; });
  let who = fleet[0], told = first; const tagged = label(s, first, () => tmp.set(who.x, 1.1, who.z), { key: true }), pole = put(g, new T.CylinderGeometry(0.02, 0.02, 0.7, 6), mat('amber'));
  s.pick = r => { // the vehicle nearest to the pointer, on the ground
    const { origin: o, direction: v } = r, k = -o.y / v.y; if (!(k > 0)) return null;
    const x = o.x + v.x * k - g.position.x, z = o.z + v.z * k; if (Math.hypot(me.x - x, me.z - z) < 0.75) return fleet[0]; /* the one to drive is easy to hit */ let best = null, d = 1;
    for (const c of fleet) { const q = Math.hypot(c.x - x, c.z - z); if (q < d) { d = q; best = c; } }
    return best;
  };
  /* truck 118 can be driven: arrows or WASD while the wheel is taken. Buildings stop it and hop, other vehicles are pushed aside and drift back */
  s.keyTruck = fleet[0]; const me = { x: fleet[0].at - HALF, z: fleet[0].road + fleet[0].side, turn: 0, v: 0 }, keys = new Set(); let ride = 0, driving = false;
  lots.forEach((b, i) => { const c = Math.floor(i / 4); b.x = (c % 8) * 4 - 14 + (i % 2 ? 0.68 : -0.68); b.z = Math.floor(c / 8) * 4 - 14 + (i % 4 > 1 ? 0.68 : -0.68); b.hop = 0; });
  fleet.forEach(c => { c.ox = c.oz = 0; });
  s.drive = on => { driving = on; keys.clear(); };
  s.key = (code, down) => { const k = { ArrowUp: 'go', KeyW: 'go', ArrowDown: 'back', KeyS: 'back', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right' }[code]; if (k) keys[down ? 'add' : 'delete'](k); return !!k; };
  const steer = dt => {
    const push = keys.has('go') - keys.has('back'), wheel = keys.has('left') - keys.has('right');
    me.v = driving ? mix(me.v, push > 0 ? 5 : push * 2.2, 1 - Math.exp(-(push ? 1.8 : 2.6) * dt)) : 0;
    me.turn += wheel * clamp(Math.abs(me.v) / 1.6) * Math.sign(me.v) * 2.6 * dt;
    me.x = clamp(me.x + Math.cos(me.turn) * me.v * dt, -HALF - 1, HALF + 1); me.z = clamp(me.z - Math.sin(me.turn) * me.v * dt, -HALF - 1, HALF + 1);
    for (const b of lots) { // out of a building by the nearest wall
      const dx = me.x - b.x, dz = me.z - b.z, ix = b.w / 2 + 0.3 - Math.abs(dx), iz = b.d / 2 + 0.3 - Math.abs(dz); if (ix <= 0 || iz <= 0) continue;
      if (ix < iz) me.x += Math.sign(dx) * ix; else me.z += Math.sign(dz) * iz;
      if (Math.abs(me.v) > 1.2) b.hop = 1; me.v *= 1 - Math.min(1, 6 * dt);
    }
    for (const c of fleet) { if (c === fleet[0]) continue; const dx = c.x - me.x, dz = c.z - me.z, d = Math.hypot(dx, dz); if (d < 0.6 && driving) { const f = (0.6 - d) / (d || 1); c.ox += dx * f; c.oz += dz * f; } }
  };
  let road = 0, was = 0; // road: the vehicles' own clock
  s.view = p => { const r = ease(ride); return { x: mix(mix(-1, 1, p), me.x, r), y: 0.4, z: mix(mix(0, 3, p), me.z, r), az: mix(-42, 22, p), el: mix(mix(44, 27, p), 42, r), w: mix(mix(27, 15, ease(p)), 9.5, r), h: mix(mix(17, 10, ease(p)), 6.5, r) }; }; // the camera goes along with a driven truck
  s.update = ({ a, t, dt }) => {
    ride = damp(ride, +driving, 3.5, dt); if (driving) steer(dt);
    road += t - was; was = t;
    lots.forEach((b, i) => { const c = Math.floor(i / 4), e = ease(clamp((a - b.at) * 2)); place(homes, i, (c % 8) * 4 - 14 + (i % 2 ? 0.68 : -0.68), 0.08, Math.floor(c / 8) * 4 - 14 + (i % 4 > 1 ? 0.68 : -0.68), { sx: b.w, sy: Math.max(0.01, b.h * e * (1 + 0.5 * Math.sin((b.hop = damp(b.hop, 0, 4, dt)) * Math.PI * 3) * b.hop) * (s.step > 1 ? 1 + 0.45 * Math.sin(t * 3.2 - (c % 8) * 0.8 - Math.floor(c / 8) * 0.5) : 1)), sz: b.d }); });
    fleet.forEach((c, i) => {
      const d = ((c.at + c.dir * c.speed * road) % (HALF * 2) + HALF * 2) % (HALF * 2) - HALF;
      if (!i) { c.x = me.x; c.z = me.z; park(0, me.x, me.z, me.turn, 1.15 + 0.5 * ease(ride)); return; }
      c.ox = damp(c.ox, 0, 0.8, dt); c.oz = damp(c.oz, 0, 0.8, dt); c.x = (c.along ? d : c.road - c.side) + c.ox; c.z = (c.along ? c.road + c.side : d) + c.oz;
      park(i, c.x, c.z, (c.along ? (c.dir > 0 ? 0 : Math.PI) : c.dir * -Math.PI / 2) + (c.ox + c.oz) * 1.5);
    });
    who = !driving && fleet.includes(hovered) ? hovered : fleet[0]; const says = driving ? `Truck 118: ${Math.round(Math.abs(me.v) * 12)} km/h` : who.userData.says; if (says !== told) tagged.el.textContent = told = says;
    pole.position.set(who.x, 0.5, who.z);
    homes.instanceMatrix.needsUpdate = cars.instanceMatrix.needsUpdate = cabs.instanceMatrix.needsUpdate = true;
  };
  return s;
}

/* Shain as a small block figure: big head, swept hair, big smile, cream hoodie, navy jacket with taupe stripes. Feet at 0, facing the reader; pose() moves the joints */
function figure(parent) {
  const paint = (c, r = 0.75) => new T.MeshStandardMaterial({ color: c, roughness: r }), skin = paint('#fdcca6', 0.55), hair = paint('#17161a', 0.55), navy = paint('#232a4d'), cream = paint('#e9ddcb'), taupe = paint('#a39c90'), denim = paint('#3a4152'), shoe = paint('#f4f4f2');
  painters.push(() => { const night = html.dataset.theme === 'dark'; hair.color.set(night ? '#35323b' : '#17161a'); navy.color.set(night ? '#46549c' : '#232a4d'); denim.color.set(night ? '#69748f' : '#3a4152'); }); // dark clothes would vanish on a dark page
  const flat = (w, h, d) => new T.BoxGeometry(w, h, d).translate(0, h / 2, 0), me = new T.Group(); parent.add(me);
  const joint = (x, y, to) => { const j = new T.Group(); j.position.set(x, y, 0); to.add(j); return j; };
  const legs = [-0.21, 0.21].map(x => { const j = joint(x, 0.5, me); put(j, box(0.34, 0.46, 0.38, 0.1), denim, 0, -0.42, 0); put(j, box(0.38, 0.2, 0.54, 0.09), shoe, 0, -0.5, 0.06); return j; });
  const body = joint(0, 0.42, me); put(body, box(0.98, 0.8, 0.62, 0.2), navy); put(body, box(0.42, 0.72, 0.1, 0.05), cream, 0, 0.04, 0.28);
  for (const x of [-1, 1]) { put(body, flat(0.07, 0.66, 0.06), taupe, x * 0.25, 0.07, 0.3); put(body, flat(0.18, 0.05, 0.03), taupe, x * 0.38, 0.4, 0.305); }
  put(body, box(0.8, 0.22, 0.66, 0.11), cream, 0, 0.7, -0.02); // the hood
  const arms = [-1, 1].map(x => { const j = joint(x * 0.56, 0.68, body); put(j, box(0.28, 0.56, 0.34, 0.12), navy, 0, -0.52, 0); put(j, flat(0.29, 0.05, 0.35), taupe, 0, -0.3, 0); put(j, box(0.24, 0.22, 0.26, 0.1), skin, 0, -0.66, 0); return j; });
  const head = joint(0, 0.82, body); put(head, box(1.16, 1.06, 1, 0.32), skin); for (const x of [-0.6, 0.6]) put(head, box(0.13, 0.24, 0.2, 0.06), skin, x, 0.36, 0);
  put(head, box(1.22, 0.5, 0.74, 0.2), hair, 0, 0.5, -0.17); put(head, box(1.22, 0.34, 1.06, 0.17), hair, 0, 0.86, -0.02); // short sides, and a quiff swept up and over
  for (const [x, y, z, w, turn] of [[-0.34, 1, 0.27, 0.52, 0.2], [0.04, 1.05, 0.3, 0.52, 0.1], [0.37, 0.99, 0.26, 0.44, -0.14], [0, 1.05, -0.16, 0.8, 0.05]]) put(head, box(w, 0.36, 0.52, 0.16), hair, x, y, z).rotation.set(-0.26, 0, turn);
  const face = decal(head, 0.92, 0.86, 0, (c, w) => {
    const u = w / 100, line = (a, colour, size) => { c.strokeStyle = colour; c.lineWidth = size * u; c.lineCap = c.lineJoin = 'round'; c.beginPath(); a.forEach((q, n) => n ? c.quadraticCurveTo(...q.map(v => v * u)) : c.moveTo(q[0] * u, q[1] * u)); c.stroke(); }, dot = (x, y, rx, ry, colour) => { c.fillStyle = colour; c.beginPath(); c.ellipse(x * u, y * u, rx * u, ry * u, 0, 0, 7); c.fill(); };
    line([[18, 29], [27, 22, 37, 27]], '#17161a', 4.5); line([[63, 27], [73, 22, 82, 29]], '#17161a', 4.5);
    for (const x of [29, 71]) { dot(x, 46, 7, 9.5, '#17161a'); dot(x + 2.4, 42, 2.7, 3.2, '#fff'); dot(x - 2.2, 50, 1.4, 1.6, '#fff'); }
    for (const x of [15, 85]) dot(x, 62, 8, 5.5, 'rgb(240 120 100 / .34)');
    c.fillStyle = '#fff'; c.strokeStyle = '#a84f42'; c.lineWidth = 2.6 * u; c.lineJoin = 'round'; c.beginPath(); c.moveTo(37 * u, 62 * u); c.quadraticCurveTo(50 * u, 66 * u, 63 * u, 62 * u); c.quadraticCurveTo(50 * u, 84 * u, 37 * u, 62 * u); c.closePath(); c.fill(); c.stroke();
  }, 384); face.rotation.x = 0; face.position.set(0, 0.45, 0.506);
  /* air: 0 on the ground, 1 at the top of a jump; squash: 1 as it crouches or lands; cheer: 1 on the last step */
  return { me, pose({ air = 0, squash = 0, turn = 0, cheer = 0, t = 0 }) {
    const tall = 1 - squash * 0.24 + air * 0.08, wide = 1 + squash * 0.14 - air * 0.04; me.scale.set(SIZE * wide, SIZE * tall, SIZE * wide); me.rotation.y = turn;
    legs[0].rotation.x = air * 0.75; legs[1].rotation.x = -air * 0.55; const wave = Math.sin(t * 8) * 0.25;
    arms[0].rotation.z = -0.16 - air * 1.7; arms[1].rotation.z = 0.16 + Math.max(air * 1.7, cheer * (2.3 + wave));
    head.rotation.set(air * -0.12, -turn * 0.35, Math.sin(t * 1.6) * 0.05); body.scale.y = 1 + Math.sin(t * 2.6) * 0.012;
  } };
}
const SIZE = 0.78;

/* 5. experience: a staircase read from the page's own list, the newest job on top. The figure jumps up it from left to right with the scroll, oldest to newest */
function stairs() {
  const s = newSet(), g = s.group, items = [...document.querySelectorAll('.roles > li')], N = items.length, WIDE = 3.3, RISE = 0.82, DEEP = 3.2;
  const years = li => { const all = li.dataset.when.split(','), from = all[0].slice(0, 4), end = all.at(-1).split(':')[1]; if (end === 'now') return `${from} to now`; const [y, m] = end.split('-').map(Number), to = m === 1 ? y - 1 : y; return +from === to ? from : `${from} to ${to}`; };
  put(g, box(N * WIDE + 1.4, 0.3, DEEP + 1.4, 0.12), mat('plate'));
  const steps = items.map((li, i) => {
    const high = (N - i) * RISE + 0.35, x = ((N - 1) / 2 - i) * WIDE, m = block(g, box(WIDE - 0.08, high, DEEP, 0.1), x, 0.3, 0);
    const face = decal(m, WIDE - 0.4, 0.74, 0, (c, w, h) => { // white in the texture, so the material can turn it dark on a white step
      c.fillStyle = '#fff'; c.textBaseline = 'middle'; c.font = `600 ${h * 0.46}px "IBM Plex Sans", sans-serif`; c.fillText(li.dataset.face, 0, h * 0.28, w); c.font = `500 ${h * 0.34}px "IBM Plex Mono", monospace`; c.fillText(years(li), 0, h * 0.78, w);
    }, 512); face.rotation.x = 0; face.position.set(0, high - 0.44, DEEP / 2 + 0.012);
    const tools = [...li.querySelectorAll('.more img')].map(e => e.getAttribute('src').split('/').pop().replace('.svg', ''));
    tools.forEach((t, k) => logo(put(m, box(0.54, 0.24, 0.54, 0.07, 0.92), mat('block'), (k - (tools.length - 1) / 2) * 0.6, high, 1.1), t, 0.36, 0.24));
    m.userData.click = () => { const [top, len] = tops[stops.findIndex(e => e.dataset.stop === 'stairs')]; scrollTo({ top: top + len * (1 - i / (N - 1)), behavior: still ? 'instant' : 'smooth' }); };
    s.picks.push(m); return { li, m, face, high, x };
  });
  const you = figure(g); let turn = 0, was = 0;
  const dark = new T.Color('#0b0c0e'), light = new T.Color('#ffffff');
  // f counts steps climbed: a pause on each one, a crouch, the jump, and a squash as it lands
  const along = f => { const i = Math.min(N - 1, Math.floor(f)), q = f - i, A = steps[N - 1 - i], B = steps[Math.max(0, N - 2 - i)], k = still ? Math.round(q) : clamp((q - 0.22) / 0.56), near = c => clamp(1 - Math.abs(q - c) / 0.1); return { x: mix(A.x, B.x, k), y: mix(A.high, B.high, k), air: still ? 0 : Math.sin(Math.PI * k), squash: still ? 0 : Math.max(near(0.17), near(0.83)) }; };
  s.view = p => { const q = along(clamp(p) * (N - 1)), near = tall || flat; return { x: q.x * (near ? 0.9 : 0.78), y: near ? q.y + 0.1 : q.y * 0.55 + 1, z: 0, az: mix(-24, 10, p), el: 17, w: near ? 10.5 : 14.5, h: near ? 7 : 8.8 }; };
  s.update = ({ p, a, t, dt }) => {
    const f = clamp(p) * (N - 1), now = N - 1 - Math.round(f), up = i => still ? 1 : Math.max(0.01, ease(clamp((a - (N - 1 - i) * 0.06) * 3)));
    steps.forEach((q, i) => {
      q.m.scale.y = up(i); q.m.userData.on = +(i === now || hovered === q.m); q.face.material.color.copy(dark).lerp(light, still ? q.m.userData.on : q.m.userData.glow);
      const open = i === now; if (q.li.classList.contains('is-on') !== open) q.li.classList.toggle('is-on', open);
    });
    const at = along(f), way = f < was - 1e-4 ? -1 : 1, cheer = ease(clamp((f - N + 1.15) / 0.15)); if (Math.abs(f - was) > 1e-4) was = f;
    turn = still ? 0 : damp(turn, at.air > 0.05 ? way * 0.85 : 0, 9, dt);
    you.me.position.set(at.x, 0.3 + at.y * up(now) + at.air * 1.15 + (still ? 0 : cheer * Math.abs(Math.sin(t * 4.5)) * 0.28), -0.3); you.pose({ ...at, turn, cheer, t: still ? 0 : t });
  };
  return s;
}

/* 6. the stack: 24 tools, 24 keys */
function keyboard() {
  const s = newSet(), g = s.group, tools = [...document.querySelectorAll('.tools [data-icon]')];
  put(g, box(12.4, 0.5, 5.1, 0.2), mat('plate'));
  const capGeo = box(1.34, 0.8, 1.34, 0.15, 0.84);
  const keys = tools.map((el, i) => {
    const m = block(g, capGeo, (i % 8 - 3.5) * 1.47, 0.42, (Math.floor(i / 8) - 1) * 1.47);
    logo(m, el.dataset.icon, 0.66, 0.8); m.userData.click = () => { m.userData.hit = 1; };
    s.picks.push(m); label(s, el.textContent, () => tmp.copy(m.position).setY(m.position.y + 1.5), { key: true, show: () => hovered === m });
    return { m, at: rnd() * 0.45, from: 5 + rnd() * 5, turn: (rnd() - 0.5) * 3 };
  });
  s.view = p => ({ x: 0, y: 0.6, z: 0, az: mix(-28, 14, p), el: mix(38, 50, p), w: 14.2, h: 8.4 });
  s.update = ({ a, t, dt }) => keys.forEach(({ m, at, from, turn }, i) => {
    const e = still ? 1 : 1 - (1 - clamp((a - at) * 1.9)) ** 3, u = m.userData, wave = still ? 0 : Math.max(0, Math.sin(t * 1.6 - i % 8 * 0.45 - Math.floor(i / 8) * 0.6) - 0.86) * 1.6;
    u.hit = damp(u.hit || 0, 0, 5, dt); u.press = damp(u.press || 0, hovered === m ? 1 : 0, 14, dt);
    m.position.y = 0.42 + (1 - e) * from - u.press * 0.2 - wave - u.hit * 0.2; m.rotation.set((1 - e) * turn, 0, (1 - e) * turn);
    u.on = +(hovered === m && u.hit > 0.3);
  });
  return s;
}

/* 7. contact: the last keypad, its small keys read from the footer's links */
function enterKey() {
  const s = newSet(), g = s.group, links = [...document.querySelectorAll('.footer [data-key]')];
  put(g, box(10.6, 0.5, 5.6, 0.25), mat('plate'));
  const key = (w, h, d, x, z, from, text, size, href) => {
    const m = block(g, box(w, h, d, 0.2, 0.9), x, 0.4, z, from);
    word(m, text, w * 0.8, w * 0.8 * size, h, () => from === 'accent' ? '#ffffff' : '#0b0c0e', 0.72);
    m.userData.click = () => { location.href = href; }; s.picks.push(m); return m;
  };
  const keys = links.map((a, i) => key(3.1, 0.9, 1.6, (i - 1) * 3.3, -1.65, 'block', a.textContent, 0.25, a.href));
  keys.push(key(9.7, 1.3, 3, 0, 0.95, 'accent', 'Email me \u21b5', 0.2, document.querySelector('#contact .btn').href));
  s.view = p => ({ x: 0, y: 0.6, z: 0, az: mix(-26, -12, p), el: 40, w: 12.6, h: 7 });
  s.update = ({ t, dt }) => keys.forEach((m, i) => { const u = m.userData, wave = still ? 0 : Math.max(0, Math.sin(t * 1.3 - i * 0.5) - 0.9) * 1.8; u.press = damp(u.press || 0, hovered === m ? 1 : 0, 12, dt); m.position.y = 0.4 - u.press * 0.28 - wave; });
  return s;
}

const stops = [...document.querySelectorAll('[data-stop]')];
const build = { platform, migration, layers, city, stairs, keyboard, enterKey };
const sets = stops.map(el => build[el.dataset.stop]());
sets.forEach((s, i) => { s.group.position.x = i * GAP; });
const TAIL = 16, tail = many(scene, box(0.62, 0.62, 0.62, 0.1), TAIL, mat('accent')); // smaller requests hop along behind the rider, only while the camera is between two sets
/* the name of the next stop, lying on the floor: grey letters that turn blue as the rider passes. One pair of textures serves every flight */
const names = stops.map(e => document.querySelector(`.nav__links [href="#${e.id}"]`)?.textContent || 'Contact');
const sign = (() => {
  const w = innerWidth < 1024 ? 15 : 27, d = w * 0.26; let text = '';
  const make = colour => decal(scene, w, d, 0, (c, cw, ch) => {
    c.font = `600 ${ch * 0.8}px "IBM Plex Sans", sans-serif`; c.letterSpacing = `${-ch * 0.03}px`; const wide = c.measureText(text).width; if (wide > cw * 0.96) c.font = `600 ${ch * 0.8 * cw * 0.96 / wide}px "IBM Plex Sans", sans-serif`;
    c.fillStyle = '#' + C[colour].getHexString(); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(text, cw / 2, ch * 0.54);
  }, innerWidth < 1024 ? 1024 : 2048);
  const base = make('line'), fill = make('accent'); painters.push(() => { base.userData.redraw(); fill.userData.redraw(); });
  return (i, x, alpha) => {
    base.visible = alpha > 0.01; fill.visible = false; if (!base.visible) return;
    if (names[i + 1] !== text) { text = names[i + 1]; base.userData.redraw(); fill.userData.redraw(); }
    const mid = (i + 0.5) * GAP, f = clamp((x - mid + w / 2) / w); base.position.set(mid, 0.012, -d * 0.72); base.material.opacity = alpha * 0.55;
    fill.visible = f > 0.002; fill.scale.x = f || 1; fill.material.map.repeat.x = f || 1; fill.position.set(mid - w / 2 + w * f / 2, 0.016, -d * 0.72); fill.material.opacity = alpha;
  };
})();
const rider = put(scene, box(0.9, 0.9, 0.9, 0.13), mat('accent')); // the request itself, on its way to the next set

/* the floor: keycaps that follow the camera in whole steps, so it never seems to move. They lie level round a set and along the path, stand up in steps behind it,
   sink under the mouse, light up as the rider passes, and wave() sends a ring through them */
const keys = (() => {
  const step = 2.1, nx = innerWidth < 1024 ? 44 : 58, nz = 46, sky = { value: 2 }, high = { value: 1 }, mouse = V(0, 0, 0), waves = [], base = new T.Color(), city = stops.findIndex(e => e.dataset.stop === 'city'); let now = 0;
  const cap = (() => { // only the sides and a soft top edge: a tenth of the triangles of box()
    const wide = 0.99, soft = 0.1, corner = 0.16, at = [], up = [], idx = [], ring = [];
    for (let k = 0; k < 4; k++) for (const a of [-1, 0, 1]) { const o = (k * 2 + 1) * Math.PI / 4, q = o + a * Math.PI / 4, m = (wide - corner) * Math.SQRT2; ring.push([Math.cos(o) * m + Math.cos(q) * corner, Math.sin(o) * m + Math.sin(q) * corner, Math.cos(q), Math.sin(q)]); }
    for (const [y, f] of [[-9, 0], [-soft, 0], [-soft, Math.PI / 4], [-soft, Math.PI / 2]]) for (const [x, z, u, v] of ring) { const c = soft * (1 - Math.cos(f)); at.push(x - u * c, y + soft * Math.sin(f), z - v * c); up.push(u * Math.cos(f), Math.sin(f), v * Math.cos(f)); }
    at.push(0, 0, 0); up.push(0, 1, 0);
    for (let i = 0; i < 12; i++) { const j = (i + 1) % 12; for (let a = 0; a < 36; a += 12) idx.push(a + i, a + 12 + i, a + j, a + j, a + 12 + i, a + 12 + j); idx.push(48, 36 + j, 36 + i); }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(at), 3)); g.setAttribute('normal', new T.BufferAttribute(new Float32Array(up), 3)); g.setIndex(idx); return g;
  })();
  const melt = (m, shade = '') => { m.onBeforeCompile = sh => { // into the page colour under centred text, and darker towards the foot
    Object.assign(sh.uniforms, { sky1: sky, high });
    sh.vertexShader = 'varying float deep;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n deep = -position.y;');
    sh.fragmentShader = 'uniform float sky1, high; varying float deep;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', shade + '\n#include <opaque_fragment>').replace('#include <fog_fragment>', '#include <fog_fragment>\n gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, smoothstep(sky1 - .75, sky1 + .02, gl_FragCoord.y / high * 2. - 1.));');
  }; return m; };
  const m = many(scene, cap, nx * nz, melt(new T.MeshStandardMaterial({ roughness: 0.85 }), 'outgoingLight *= 1. - .34 * smoothstep(.1, 2.6, deep);'));
  const bed = put(scene, new T.PlaneGeometry(400, 400), melt(new T.MeshBasicMaterial())); bed.rotation.x = -Math.PI / 2; bed.castShadow = bed.receiveShadow = false; // seen where a gap points straight at the camera
  painters.push(() => bed.material.color.copy(C.grey).lerp(C.page, html.dataset.theme === 'dark' ? 0.85 : 0.1));
  return {
    sky, mouse, wave(x, z) { if (!still && !paused) { waves.unshift([x, z, now]); waves.length = Math.min(4, waves.length); } },
    frame(c, t, run) {
      now = t; high.value = H * ratio; bed.position.set(c.x, -0.45, 0);
      const az = c.az * Math.PI / 180, fx = -Math.sin(az), fz = -Math.cos(az), cx = Math.round((c.x + fx * 18) / step), cz = Math.round((c.z + fz * 18) / step), dark = html.dataset.theme === 'dark', at = rider.position;
      while (waves.length && t - waves.at(-1)[2] > 5) waves.pop();
      for (let i = 0; i < nx * nz; i++) {
        const ix = cx + i % nx - nx / 2, iz = cz + Math.floor(i / nx) - nz / 2, x = ix * step, z = iz * step, v = Math.sin(ix * 12.9898 + iz * 78.233) * 43758.5453, n = v - Math.floor(v); // n: the key's own random number
        const j = clamp(Math.round(x / GAP), 0, stops.length - 1), d = Math.min(Math.max(0, Math.hypot(x - j * GAP, z) - (j === city ? 21 : 11)), Math.max(0, Math.abs(z) - 7)); // how far from a set and from the path
        const far = ease(clamp(d / 16)) * ease(clamp(((x - c.x) * fx + (z - c.z) * fz + 6) / 14)), swell = 0.5 + 0.5 * Math.sin(x * 0.17 + t * 0.35) * Math.sin(z * 0.2 - t * 0.28);
        const near = mouse.y * Math.exp(-((x - mouse.x) ** 2 + (z - mouse.z) ** 2) * 0.07); let y = far * (0.35 + n * n * 1.7 + swell * 1.5) - 0.05 * swell * (1 - far) - near * 0.22, blue = near * 0.75 + run * Math.exp(-((x - at.x) ** 2 + (z - at.z) ** 2) * 0.03);
        for (const [wx, wz, w0] of waves) { const age = t - w0, q = Math.exp(-((Math.hypot(x - wx, z - wz) - age * 13) ** 2) * 0.12 - age * 0.9); y += q * mix(-0.32, 1.3, Math.min(far, clamp(d / 3))); blue += q * 0.85; }
        place(m, i, x, y - 0.03, z);
        m.setColorAt(i, base.copy(C.page).lerp(dark ? C.plate : C.grey, dark ? 0.12 + n * 0.3 : 0.1 + n * 0.16).lerp(C.accent, Math.min(0.9, blue)));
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
const sideways = matchMedia('(max-width: 1023px) and (min-aspect-ratio: 6/5)');
function measure() {
  const w = innerWidth, h = root.clientHeight, resized = w !== W || h !== H, turned = tops.length && w !== W && locate(pos); W = w; H = h; flat = sideways.matches; tall = W < 1024 && !flat; // h is the screen without the browser's bars, so they can slide away without a resize
  tops = stops.map(e => { const r = e.getBoundingClientRect(); return [r.top + scrollY, Math.max(0, r.height - H)]; });
  free = stops.map((el, i) => { // the room under each stop's text, with the browser's bars showing
    const under = el.querySelector('.stop__copy, .hero__c').getBoundingClientRect().bottom - (el.querySelector('.stop__pin') || el).getBoundingClientRect().top + 12;
    const foot = i ? i === stops.length - 1 ? document.querySelector('.footer').offsetHeight : 12 : (el.querySelector('.hero__hint').offsetHeight || -8) + 20;
    const low = labelBox.clientHeight - foot, high = Math.min(under, low - H * 0.2); return { under, fh: (low - high) / H, cy: (low + high) / 2 / H - 0.5 };
  });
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
  if (W >= 1600 && (side === 'left' || side === 'right')) return { fw: 0.6, fh: 0.8, cx: side === 'left' ? 0.185 : -0.185, cy: 0.03 };
  if (side === 'left') return { fw: 0.56, fh: 0.8, cx: 0.205, cy: 0.03 };
  if (side === 'right') return { fw: 0.56, fh: 0.8, cx: -0.205, cy: 0.03 };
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
const clears = (i, side) => tall ? side === 'top' && i > 0 : sideOf(i) === side;
/* the steps beside a set: the scroll through the stop is split evenly between them */
const tales = stops.map(el => [...el.querySelectorAll('.how > div')]);
tales.forEach((rows, i) => rows.forEach((r, n) => r.addEventListener('click', () => scrollTo({ top: tops[i][0] + tops[i][1] * (n + 0.5) / rows.length, behavior: still ? 'instant' : 'smooth' }))));
const tell = (i, p) => {
  const rows = tales[i], n = Math.min(rows.length - 1, Math.floor(p * rows.length)); if (!rows.length || sets[i].step === n) return;
  sets[i].step = n; rows.forEach((r, j) => r.classList.toggle('is-on', j === n)); const list = rows[n].parentNode.style; list.setProperty('--y', rows[n].offsetTop + 'px'); list.setProperty('--k', (n + 1) / rows.length);
};
let leanX = 0, leanY = 0, wantX = 0, wantY = 0, shown = null, near = false;
const ray = new T.Raycaster(), point = new T.Vector2(), cursor = new T.Vector2();
function frame(t, dt) {
  let { i, p, k } = locate(pos);
  if (still && k) { if (k > 0.5) { i++; p = 0; } k = 0; }
  tell(i, k ? 1 : p);
  const e = ease(k), n = Math.min(i + 1, sets.length - 1), finished = still && stops[i].dataset.stop !== 'stairs';
  if (finished) p = 1;
  sets.forEach((s, j) => { const on = j === i || (k > 0 && j === n); if (on && !s.group.visible) s.enter?.(j === i ? p : 0, j !== i); s.group.visible = on; });
  sets[i].update({ p, a: 1, t, dt }); if (k > 0) sets[n].update({ p: 0, a: k, t, dt });
  const A = shot(i, p), B = k > 0 ? shot(n, 0) : A, c = {};
  for (const key in A) c[key] = mix(A[key], B[key], e);
  c.dist += Math.sin(Math.PI * e) * 5;
  leanX = damp(leanX, wantX, 4, dt); leanY = damp(leanY, wantY, 4, dt);
  const az = (c.az + leanX * 5) * Math.PI / 180, el = (c.el - leanY * 3) * Math.PI / 180;
  camera.position.set(c.x + c.dist * Math.sin(az) * Math.cos(el), c.y + c.dist * Math.sin(el), c.z + c.dist * Math.cos(az) * Math.cos(el));
  camera.lookAt(c.x, c.y, c.z); camera.setViewOffset(W, H, -c.cx * W, -c.cy * H, W, H);
  scene.fog.near = c.dist + 10; scene.fog.far = c.dist + 44;
  sun.target.position.set(c.x, 0, c.z); sun.position.set(c.x + 11, 30, c.z + 15);
  const leave = clamp(k * 5), land = clamp(k * 5 - 4), aloft = k > 0 ? leave * (1 - land) : 0; // 1 while the camera is on its way
  tail.visible = aloft > 0.01;
  if (tail.visible) {
    const x0 = i * GAP + 8, x1 = n * GAP - 9, x = mix(x0, x1, e);
    rider.position.set(x, 0.03, 0); rider.scale.setScalar(sets[n].arrive ? leave : aloft); sets[n].arrive?.(x - n * GAP);
    for (let j = 0; j < TAIL; j++) { const q = x - 1.15 - j * 0.86, size = q > x0 ? aloft * (1 - j / TAIL) : 0.001; place(tail, j, q, 0.03 + Math.abs(Math.sin(t * 5 - j * 0.75)) * 0.55 * size, 0, { sx: size, sy: size, sz: size }); }
    tail.instanceMatrix.needsUpdate = true;
  }
  rider.visible = tail.visible && !(sets[n].arrive && sets[n].hit); // after the crash the cube belongs to the set
  sign(i, rider.position.x, n > i ? aloft : 0);
  keys.sky.value = mix(k > 0 ? mix(skyline(i), skyline(n), land) : skyline(i), 2.4, tall ? 0 : aloft); if (tall) root.style.setProperty('--under', Math.round(c.under) + 'px');
  ray.setFromCamera(cursor, camera); const far = -ray.ray.origin.y / ray.ray.direction.y; // the mouse, on the floor
  if (far > 0) ray.ray.at(far, tmp); keys.mouse.set(tmp.x, damp(keys.mouse.y, near && far > 0 && !paused && !still ? 0.9 : 0, 5, dt), tmp.z);
  keys.frame(c, t, aloft);
  const here = still ? i : Math.abs(scrollY - pos) > H * 0.7 ? -1 : k < 0.05 ? i : k > 0.86 ? n : -1; // no text while flying past
  if (here !== shown) { shown = here; letGo(); if (stops[here]?.dataset.stop !== 'city') wheel(false); stops.forEach((el, j) => { el.classList.toggle('is-here', j === here); if (!j) el.classList.toggle('is-away', here !== 0); }); }
  for (const m of lit) { if (!m.parent.visible) continue; const u = m.userData; u.glow = damp(u.glow, u.on, 9, dt); m.material.color.copy(C[u.from]).lerp(C.accent, u.glow); }
  for (const [side, el] of scrims) el.style.opacity = (k > 0 ? Math.max(clears(i, side) * (1 - leave), clears(n, side) * land) : +clears(i, side)).toFixed(2);
  camera.updateMatrixWorld();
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
  renderer.render(scene, camera);
}

/* ------------------------------------------------------------------ pointer: whatever is on screen can be touched, also between two stops; the page's own links win */
const pick = e => {
  if (e.target.closest?.('a, button, input, .nav, .how')) return null;
  point.set(e.clientX / W * 2 - 1, 1 - e.clientY / H * 2); ray.setFromCamera(point, camera);
  for (const s of sets) { const hit = s.group.visible && (s.pick ? s.pick(ray.ray) : ray.intersectObjects(s.picks, false)[0]?.object); if (hit) return hit; }
  return null;
};
const owner = m => sets.find(s => s.group === m.parent);
/* the mouse can take a block and throw it; a press that never moves is still a click */
let taken = null, thrown = false;
const letGo = () => { if (taken?.on) { taken.set.drop(); thrown = true; } taken = null; html.classList.remove('is-grabbing'); };
addEventListener('pointerdown', e => {
  thrown = false; if (e.pointerType !== 'mouse' || e.button || still) return; const hit = pick(e);
  if (!hit && keys.mouse.y > 0.05 && !e.target.closest?.('a, button, input, label, .nav, .how')) keys.wave(keys.mouse.x, keys.mouse.z);
  if (!hit?.userData.body) return;
  taken = { hit, set: owner(hit), x: e.clientX, y: e.clientY, on: false }; e.preventDefault();
});
addEventListener('pointerup', letGo); addEventListener('pointercancel', letGo); addEventListener('blur', letGo);
addEventListener('pointermove', e => {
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
const drive = document.querySelector('.drive button'), town = sets[stops.findIndex(e => e.dataset.stop === 'city')]; let atWheel = false;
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

/* ------------------------------------------------------------------ run */
let ratio = Math.min(devicePixelRatio, innerWidth < 1024 ? 1.5 : 1.75), last = 0, clock = 0, slow = 0, frames = 0;
renderer.setPixelRatio(ratio);
theme(); measure();
new MutationObserver(() => { theme(); dirty = true; }).observe(html, { attributes: true, attributeFilter: ['data-theme'] });
new ResizeObserver(measure).observe(document.body); addEventListener('resize', measure); document.fonts.ready.then(measure);
addEventListener('scroll', () => { dirty = true; }, { passive: true });
Promise.all(['500 40px "IBM Plex Mono"', '600 40px "IBM Plex Sans"'].map(f => document.fonts.load(f))).catch(() => {}).then(() => textures.forEach(f => f()));
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); html.classList.remove('is-3d', 'is-drawn'); renderer.setAnimationLoop(null); });
renderer.setAnimationLoop(now => {
  const raw = (now - last) / 1000, dt = Math.min(raw, 0.1); last = now;
  if (still) { pos = scrollY; if (dirty) { dirty = false; frame(0, 1); } } else {
    pos = Math.abs(scrollY - pos) < 0.3 ? scrollY : damp(pos, scrollY, 7, dt);
    if (!paused) clock += dt;
    frame(clock, dt);
    slow += raw; if (++frames === 45) { if (slow / 45 > 0.026 && ratio > 0.8) renderer.setPixelRatio(ratio = Math.max(0.8, ratio * 0.8)); slow = frames = 0; } // a slow machine gets fewer pixels
  }
  if (!html.classList.contains('is-drawn')) html.classList.add('is-drawn');
});
