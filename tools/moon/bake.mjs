// The near side of the Moon as one picture: NASA's colour map, lit from the upper left over NASA's real heights, nearly full so that it stays round. Needs ImageMagick.
// Maps: https://svs.gsfc.nasa.gov/4720 (CGI Moon Kit, NASA's Scientific Visualization Studio): lroc_color_2k.jpg, ldem_16_uint.tif
// node tools/moon/bake.mjs lroc_color_2k.jpg ldem_16_uint.tif assets/world/moon.webp
import { execFileSync as run } from 'node:child_process';
const [color, height, out] = process.argv.slice(2), N = 512, SS = 3, M = N * SS, big = { maxBuffer: 1 << 28 };
const [cw, ch] = [2048, 1024], [hw, hh] = [2880, 1440], C = run('magick', [color, '-resize', `${cw}x${ch}!`, '-depth', '8', 'rgb:-'], big), hb = run('magick', [height, '-resize', `${hw}x${hh}!`, '-depth', '16', '-endian', 'LSB', 'gray:-'], big), Z = new Uint16Array(hb.buffer.slice(hb.byteOffset, hb.byteOffset + hb.length));
const at = (A, w, h, n, u, v, k) => { u = (u % 1 + 1) % 1 * w - 0.5; v = Math.min(h - 1.001, Math.max(0, v * h - 0.5)); const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y, g = (i, j) => A[(j * w + (i + w) % w) * n + k]; return (g(x, y) * (1 - fx) + g(x + 1, y) * fx) * (1 - fy) + (g(x, y + 1) * (1 - fx) + g(x + 1, y + 1) * fx) * fy; };
const L = [-0.40, 0.33, 0.855], sum = new Float32Array(N * N * 3), STEEP = 0.5 / 1737.4 * 3.2 * hw / (2 * Math.PI); // the heights are in half metres (per 1000), shown 3.2 times as steep
for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
  let x = (i + 0.5) / M * 2 - 1, y = 1 - (j + 0.5) / M * 2; const far = Math.hypot(x, y); if (far > 0.998) { x *= 0.998 / far; y *= 0.998 / far; } /* the rim runs on into the corners: no dark fringe */ const z = Math.sqrt(1 - x * x - y * y), lon = Math.atan2(x, z), lat = Math.asin(y), u = lon / (2 * Math.PI) + 0.5, v = 0.5 - lat / Math.PI;
  const c = Math.max(0.15, Math.cos(lat)), e = 1 / hw, dx = (at(Z, hw, hh, 1, u + e, v, 0) - at(Z, hw, hh, 1, u - e, v, 0)) / 2 / 1000 * STEEP / c, dy = (at(Z, hw, hh, 1, u, v - e * 2, 0) - at(Z, hw, hh, 1, u, v + e * 2, 0)) / 4 / 1000 * STEEP * 1;
  const E = [Math.cos(lon), 0, -Math.sin(lon)], S = [-Math.sin(lat) * Math.sin(lon), Math.cos(lat), -Math.sin(lat) * Math.cos(lon)]; let n = [x - E[0] * dx - S[0] * dy, y - S[1] * dy, z - E[2] * dx - S[2] * dy]; const q = Math.hypot(...n); n = n.map(a => a / q);
  const flat = x * L[0] + y * L[1] + z * L[2], sun = Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) * Math.min(1, Math.max(0, flat * 3.2 + 0.4)), lit = 0.16 + 0.98 * sun ** 0.7, o = (Math.floor(j / SS) * N + Math.floor(i / SS)) * 3; // dust throws light back: hardly darker towards the edge
  for (let k = 0; k < 3; k++) { const a = (at(C, cw, ch, 3, u, v, k) / 255) ** 2.2; sum[o + k] += 1 - Math.exp(-1.15 * (a * 1.55) ** 1.2 * lit); }
}
const px = Buffer.from(sum.map(a => Math.round(255 * (a / SS / SS) ** (1 / 2.2))));
run('magick', ['-size', `${N}x${N}`, '-depth', '8', 'rgb:-', '-quality', '84', out], { input: px }); console.log(out);
