#version 300 es
// a valley: snow mountains, forest, meadows, a river in an S. rgb = colour by day (sRGB), a = 1 land, .78 water, 0 sky
precision highp float; uniform vec2 full, at; uniform float ss; out vec4 result;
float dice(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13 + p.y * 3.7); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(dice(i), dice(i + vec2(1, 0)), f.x), mix(dice(i + vec2(0, 1)), dice(i + 1.), f.x), f.y); }
const mat2 T = mat2(.8, -.6, .6, .8);
float fbm(vec2 p, int n) { float s = 0., a = .5; for (int i = 0; i < n; i++) { s += a * noise(p); p = T * p * 2.03 + 17.3; a *= .5; } return s; }
vec2 way(vec2 i) { float a = 6.2832 * dice(i + 31.7); return vec2(cos(a), sin(a)); }
float slope(vec2 p) { vec2 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.); return 1.5 * mix(mix(dot(way(i), f), dot(way(i + vec2(1, 0)), f - vec2(1, 0)), u.x), mix(dot(way(i + vec2(0, 1)), f - vec2(0, 1)), dot(way(i + 1.), f - 1.), u.x), u.y); }
float ridge(vec2 p, int n) { float s = 0., a = .6; for (int i = 0; i < n; i++) { float v = slope(p), r = 1. - sqrt(v * v + .0016); s += a * r * r * (i == 0 ? 1. : .35 + s); p = T * p * 2.05 + 9.1; a *= .46; } return s; }
float bend(float z) { return z * mix(.53, .34, smoothstep(33., 46., z)) * sin(.4488 * (z - 20.) + 1.571); }
float river(vec2 p) { float e = .05, x = bend(p.y), k = (bend(p.y + e) - x) / e; return abs(p.x - x) / sqrt(1. + k * k); }
float width(float z) { return .5 + .052 * z; }
float shore(vec2 p) { vec2 q = (p - vec2(2., 46.)) / vec2(40., 10.); float lake = (length(q) - 1. + (fbm(p * .11 + 7., 3) - .45) * .55) * 7.; return min(p.y > 40. ? 9. : river(p) - width(p.y), lake); } // how far to the water: a river that runs out of a lake
float land(vec2 p, int fine) { float d = shore(p), bank = smoothstep(0., 4., d), h = -.16 + .22 * smoothstep(-.15, .15, d);
  h += bank * (.04 + mix(.22, .8, smoothstep(50., 64., p.y)) * fbm(p * .13 + 3., 3));
  float side = smoothstep(50., 66., p.y + abs(p.x) * .2), far_ = smoothstep(60., 84., p.y);
  h += bank * side * (3.4 * fbm(p * .07 + 5.2, 3) - .6 + far_ * 15. * pow(ridge(p * .031 + vec2(7.3, 4.1), 5), 1.5));
  return h; }
float wood(vec2 p, float h) { return smoothstep(.57, .74, fbm(p * .27 + 40., 3)) * smoothstep(1.2, 3.6, shore(p)) * smoothstep(3.4, 2.2, h) * smoothstep(30., 22., p.y) * (1. - smoothstep(.27, .35, abs(p.x) / p.y) * smoothstep(.68, .6, abs(p.x) / p.y) * .97); }
float trees(vec2 p, float h, out float who) { who = 0.; if (p.y > 30.) return 0.; float best = 0.; vec2 g = p / .3, i = floor(g); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 c = i + vec2(x, y), o = c + .5 + (vec2(dice(c + 3.1), dice(c + 8.7)) - .5) * .7; float r = dice(c + 1.7); vec2 q = o * .3; if (wood(q, h) < r) continue; bool fir = dice(c + 11.) > .35; float tall = fir ? .26 + .16 * dice(c + 5.) : .17 + .06 * dice(c + 5.), l = length(g - o) * .3 / (fir ? .085 : .105), t = fir ? tall * (1. - pow(min(l, 1.), .85)) : l < 1. ? tall * (.35 + .65 * sqrt(1. - l * l)) : 0.; if (t > best) { best = t; who = .3 + .7 * r; } } return best; }
float map(vec2 p, int fine, out float who) { float h = land(p, fine); who = 0.; return h + (h > .04 ? trees(p, h, who) : 0.); }
float march(vec3 o, vec3 d, float far, int fine, out float who) { float t = 1.2; for (int i = 0; i < 420; i++) { vec3 p = o + d * t; if (p.y > 17. && d.y > 0.) break; float g = p.y - max(map(p.xz, fine, who), 0.); if (g < .0007 * t) return t; t += clamp(g * .32, .0016 * t, .8); if (t > far) break; } return -1.; }
const vec3 HAZE = vec3(.70, .77, .81); vec3 sky(float y) { return mix(HAZE, mix(vec3(.60, .73, .82), vec3(.33, .54, .74), smoothstep(.15, .6, y)), smoothstep(0., .22, y)); }
const vec3 SUN = normalize(vec3(.66, .46, -.34));
vec3 paint(vec3 o, vec3 d, float t, float who) { vec3 p = o + d * t; float e = .0016 * t + .004, w; float h = land(p.xz, 5); vec3 n = normalize(vec3(map(p.xz - vec2(e, 0), 5, w) - map(p.xz + vec2(e, 0), 5, w), 2. * e, map(p.xz - vec2(0, e), 5, w) - map(p.xz + vec2(0, e), 5, w))), g = normalize(vec3(land(p.xz - vec2(.12, 0), 4) - land(p.xz + vec2(.12, 0), 4), .24, land(p.xz - vec2(0, .12), 4) - land(p.xz + vec2(0, .12), 4)));
  float tone = fbm(p.xz * .5, 4); vec3 grass = mix(vec3(.16, .35, .14), vec3(.29, .46, .20), tone), forest = mix(vec3(.10, .23, .09), vec3(.19, .33, .12), who), rock = mix(vec3(.36, .39, .47), vec3(.46, .48, .54), fbm(p.xz * .4 + p.y * .3, 3)), c = grass;
  c = mix(c, forest * 1.35, smoothstep(.42, .62, fbm(p.xz * .33 + 40., 3)) * .75 * smoothstep(.3, .9, h) * smoothstep(24., 34., p.z)); // far woods, only a colour
  float up = smoothstep(3.6, 6.4, h + (tone - .5) * 1.8), steep = smoothstep(.86, .62, g.y); c = mix(c, rock, clamp(up + steep * smoothstep(3., 5., h), 0., 1.)); c = mix(c, vec3(.84, .86, .9), smoothstep(4.6, 8., h + (tone - .5) * 2.) * smoothstep(.2, .7, g.y)); if (who > 0.) { c = forest; n = normalize(n + vec3(0, .6, 0)); }
  float shade = 1., s = .05; for (int i = 0; i < 160; i++) { vec3 q = p + n * .02 + SUN * s; float k = q.y - land(q.xz, 4); shade = min(shade, .5 + 3.2 * k / s); if (shade < 0. || q.y > 16.) break; s += clamp(k * .3, .03, .35); } shade = mix(smoothstep(0., 1., shade), 1., .55 * smoothstep(40., 60., p.z));
  float sun = max(dot(n, SUN), 0.); vec3 lit = c * (sun * shade * vec3(1.5, 1.3, 1.02) + (.5 + .5 * n.y) * vec3(.42, .5, .66));
  float mist = 1. - exp(-pow(max(t - 6., 0.) * .0125, 1.3)); mist = max(mist, (1. - exp(-t * .02)) * exp(-max(p.y, 0.) * .8) * .75); return mix(lit, mix(HAZE, vec3(.52, .65, .8), .6 * smoothstep(2., 9., p.y)), clamp(mist, 0., .9)); }
void main() { vec4 all = vec4(0.); for (float a = 0.; a < ss; a++) for (float b = 0.; b < ss; b++) { vec2 c = (gl_FragCoord.xy + at - .5 + (vec2(a, b) + .5) / ss) / full, s = vec2((c.x - .5) * 3.4, c.y * .8 - .46) * .62; vec3 o = vec3(0., 2.1, 0.), d = normalize(vec3(s, 1.)); float who, t = march(o, d, 130., 5, who); if (t < 0.) continue; vec3 p = o + d * t; vec4 r;
    if (land(p.xz, 3) < .0) { vec3 q = vec3(p.x, .01, p.z), f = normalize(vec3(d.x, -d.y, d.z)); float w2, u = march(q, f, 70., 4, w2); vec3 up = u > 0. ? paint(q, f, u, w2) : sky(f.y * 1.6 + .12); float fres = .5 + .5 * pow(1. - max(f.y, 0.), 6.); vec3 deep = vec3(.25, .47, .62), k = mix(deep, up, clamp(fres * .7, 0., .8)); r = vec4(mix(k, sky(0.), 1. - exp(-pow(max(t - 4., 0.) * .009, 1.25))), .78); }
    else r = vec4(paint(o, d, t, who), 1.); all += vec4(r.rgb * r.a, r.a); } all /= ss * ss; vec3 c = all.a > 0. ? all.rgb / all.a : sky(0.); c = mix(c * 12.92, 1.055 * pow(max(c, .0031), vec3(1. / 2.4)) - .055, step(.0031, c)); result = vec4(c, all.a); }
