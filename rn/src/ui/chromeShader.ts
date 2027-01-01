// The residents' own background: liquid chrome, and behind the cover either their mask, whose spikes grow into a crown
// on the bass, or (no mask of their own) a chrome ball with spikes. One pass: a height field and a studio reflected in it.
// `dim` darkens it under text (lyrics, queue); from 1 to 2 it moves into the clean screen: no controls below to make
// room for, so the figure comes to the middle and the dark lower half goes.
const COMMON = `
uniform float2 size;
uniform float t;
uniform float kick;
uniform float4 age;
uniform float4 power;
uniform float3 tint;
uniform float dim;
uniform float4 smoke;

float height(float2 at) {
  // smoke: the song's own place in the pattern (x, y), and its turn and density (lib/smoke.ts)
  float2 p = smoke.xy + float2(smoke.z * at.x - smoke.w * at.y, smoke.w * at.x + smoke.z * at.y);
  float2 q = p + 0.45 * float2(sin(p.y * 1.7 + t * 0.31), cos(p.x * 1.5 - t * 0.27));
  q += 0.28 * float2(sin(q.y * 2.9 - t * 0.43), cos(q.x * 3.1 + t * 0.37));
  float4 x = (float4(length(at)) - 0.5 - age * 1.5) / 0.13;
  return 0.30 * sin(q.x * 1.9 + q.y * 1.3) + 0.17 * sin(q.y * 3.3 - q.x * 1.4 + t * 0.2)
    + 0.075 * dot(power * exp(-age * 1.6), exp(-x * x));
}
float3 studio(float3 n) {
  float3 r = float3(2.0 * n.z * n.xy, 2.0 * n.z * n.z - 1.0);
  float y = -r.y + r.x * 0.22;
  float key = smoothstep(0.34, 0.50, y) * (1.0 - smoothstep(0.62, 0.88, y));
  float rim = smoothstep(0.50, 0.60, r.x) * (1.0 - smoothstep(0.66, 0.84, r.x));
  float low = smoothstep(-0.35, -0.62, y) * (1.0 - smoothstep(-0.72, -0.95, y));
  float c = 0.04 + 0.05 * (0.5 + 0.5 * y) + 0.66 * key + 0.36 * rim + 0.14 * low
    + 0.8 * pow(max(0.0, dot(n, float3(-0.352, -0.553, 0.755))), 60.0);
  return c * mix(float3(0.86, 0.91, 1.0), tint, 0.08 + 0.55 * low + 0.25 * rim);
}
`;
const BALL = `
float4 crown(float2 p, float count, float turn, float base, float reach, float px) {
  float seg = 6.2831853 / count;
  float i = floor((atan(p.y, p.x) + turn) / seg + 0.5);
  float mid = i * seg - turn;
  float k = mod(i, count);
  float len = reach * (0.72 + 0.28 * sin(k * 2.4 + 1.0) + 0.12 * sin(t * 0.9 + k * 1.7));
  float2 dir = float2(cos(mid), sin(mid));
  float u = (dot(p, dir) - base) / len;
  if (u > 1.0 || u < -1.5) return float4(0.0);
  float w = dot(p, float2(-dir.y, dir.x));
  float edge = base * tan(seg * 0.5) * 1.02 * pow(1.0 - max(u, 0.0), 1.25);
  float across = clamp(w / max(edge, 0.0001), -1.0, 1.0);
  float3 n = normalize(float3(float2(-dir.y, dir.x) * across + dir * 0.32, 0.25 + sqrt(1.0 - across * across)));
  return float4(studio(n) * (0.75 + 0.6 * smoothstep(-0.1, 0.5, u)), smoothstep(px, -px, abs(w) - edge));
}
float3 figure(float3 col, float2 p, float2 s, float px) {
  float R = 0.70 + 0.03 * kick, d = length(p);
  col *= 0.35 + 0.65 * smoothstep(R, R + 0.75, d);
  if (d > R + 0.7) return col;
  float4 back = crown(p, 26.0, t * 0.05 + 0.12, R * 0.97, 0.18 + 0.42 * kick, px);
  col = mix(col, back.rgb * 0.5, back.a);
  float4 front = crown(p, 20.0, -t * 0.035, R * 0.96, 0.15 + 0.32 * kick, px);
  col = mix(col, front.rgb, front.a);
  float2 b = p / R;
  float3 n = normalize(float3(b - s * 0.22, sqrt(max(0.0, 1.0 - dot(b, b))) + 0.12));
  return mix(col, studio(n), smoothstep(px, -px, d - R));
}
`;
// The mask file: left half = slope of the surface (r, g) and outline (b), right half = its own light (r) and the eyes (g).
// `spikes`: base x, y, tip x, y of each spike of the right side (the mask is symmetric), in heights of the mask from its middle
// top; `reach`: how wide it is and how far it grows.
const MASK = `
const float GROW = 2.6;
uniform shader mask;
uniform float2 px2;
uniform float rage;
uniform float4 spikes[5];
uniform float2 reach[5];
float3 figure(float3 col, float2 p, float2 s, float px) {
  float TALL = 1.40 * (1.0 + 0.09 * kick);
  col *= 0.30 + 0.70 * smoothstep(0.55, 1.35, length(p));
  float2 q = float2(abs(p.x), p.y - 0.02) / TALL + float2(0.0, 0.54);
  float grown = 0.0;
  float2 move = float2(0.0);
  float sum = 0.00000001;
  for (int i = 0; i < 5; i++) {
    float2 b = spikes[i].xy, a = spikes[i].zw - b;
    float len = length(a); a /= len;
    float2 o = q - b;
    float u = dot(o, a);
    if (u <= 0.0) continue;
    // The third spike points at the viewer, right under the second: it hardly grows, or the two melt into one slab.
    float wide = reach[i].x * (i == 1 ? 0.62 : 1.0);
    float grow = kick * reach[i].y * GROW * (i == 2 ? 0.12 : i == 1 ? 1.25 : 1.0) * (0.92 + 0.08 * sin(t * 1.3 + float(i) * 2.1));
    float w = dot(o, float2(-a.y, a.x)) / wide;
    float m = exp(-w * w * w * w);
    float soft = u * u / (u + len * 0.25);
    float back = (soft - soft * len / (len + grow)) * m;
    move -= a * back * back * back;
    sum += back * back;
    grown = max(grown, back);
  }
  q += move / sum; // where two overlap, the one that pulls harder wins
  if (q.x > 0.4565 || q.y < 0.002 || q.y > 0.998) return col;
  float2 uv = float2(0.4571 + (p.x < 0.0 ? -q.x : q.x), q.y) * px2.y;
  float3 g = mask.eval(float2(min(uv.x, px2.x - 1.0), uv.y)).rgb;
  if (g.b < 0.02) return col;
  float2 lit = mask.eval(uv + float2(px2.x, 0.0)).rg;
  float light = lit.r;
  float2 slope = (g.rg - 0.5) * 2.0;
  float3 n = normalize(float3(slope * 1.15 - s * 0.10, sqrt(max(0.05, 1.0 - dot(slope, slope)))));
  float3 metal = studio(n) * (0.35 + 0.95 * light) + float3(0.88, 0.92, 1.0) * (0.03 + 0.30 * light * light * light);
  metal *= 1.0 + grown * 3.0;
  float solid = smoothstep(0.35, 0.65, g.b);
  float eye = smoothstep(0.3, 0.7, lit.g);
  // Empty black eyes; they burn red only at the drop.
  metal = mix(metal, float3(1.0, 0.06, 0.08) * rage * (0.75 + 0.75 * kick), eye);
  float2 glow = (q - float2(0.17, 0.515)) / float2(0.13, 0.075);
  metal += float3(0.55, 0.02, 0.03) * rage * (0.4 + 0.6 * kick) * exp(-dot(glow, glow)) * (1.0 - eye);
  return mix(col, metal, solid);
}
`;
const MAIN = `
half4 main(float2 xy) {
  float clean = clamp(dim - 1.0, 0.0, 1.0);
  // In a window wider than high the figure follows its height, and is smaller while the buttons are there.
  bool lying = size.x > size.y;
  float px = 1.7 / min(size.x, size.y * (lying ? mix(0.50, 0.72, clean) : 0.72));
  float2 p = (xy - size * float2(0.5, mix(lying ? 0.385 : 0.36, 0.46, clean))) * px;
  float v = xy.y / size.y;
  float e = 0.008;
  float h = height(p);
  float2 s = float2(height(p + float2(e, 0.0)) - h, height(p + float2(0.0, e)) - h) / e;
  float3 col = figure(studio(normalize(float3(-s * 1.15, 1.0))), p, s, px);
  col *= mix(mix(0.92, 0.38, smoothstep(0.52, 0.68, v)), mix(0.95, 0.45, smoothstep(0.78, 0.94, v)), clean) * smoothstep(-0.10, 0.14, v) * min(dim, 1.0);
  col = col / (1.0 + col * 0.55);
  return half4(half3(col), 1.0);
}`;
export const CHROME_BALL = COMMON + BALL + MAIN;
export const CHROME_MASK = COMMON + MASK + MAIN;
/** With a figure of the resident's own, drawn by a `float3 figure(float3 col, float2 p, float2 s, float px)` from their file. */
export const chromeWith = (look: string) => COMMON + 'uniform float rage;\n' + (look.includes('hornsA') ? 'uniform float3 hornsA;\nuniform float3 hornsB;\n' : '') + look + MAIN;
