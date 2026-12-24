export const vertexShader = /* glsl */ `
uniform float uNear;
uniform float uFar;
uniform float uSpread;
uniform float uTime;
uniform float uFell;
uniform vec3 uPress;

varying vec3 vWorld;
varying vec3 vNormalW;
varying float vLift;

float ridge(float d, float centre, float width) {
  float t = (d - centre) / width;
  return exp(-t * t);
}

// Land height. d is distance from the camera plane (world -z).
float land(float x, float d) {
  float s = x / (d * uSpread + 0.001);
  float k = clamp(0.55 / uSpread, 0.85, 2.2);
  float xs = x * k;

  float h = 0.07 * sin(x * 0.23 + 1.3) * sin(d * 0.17) * smoothstep(8.0, 18.0, d);

  // Three long ridges crossing at different angles: a near one on the left,
  // a middle one that climbs to the right and the far skyline.
  float c1 = 41.0 + 0.3 * xs + 4.0 * sin(xs * 0.11 + 1.0) + 2.2 * sin(xs * 0.31);
  float roll = 0.42 * sin(xs * 0.24 + 0.9) + 0.18 * sin(xs * 0.57);
  h += (0.55 + roll + 1.35 * (1.0 - smoothstep(-0.55, 0.45, s))) * ridge(d, c1, 7.5) * smoothstep(19.0, 30.0, d);

  float c2 = 62.0 - 0.6 * xs + 5.0 * sin(xs * 0.07 + 4.0) + 3.0 * sin(xs * 0.19 + 2.0);
  h += (1.0 + 0.4 * sin(xs * 0.09 + 0.4) + 2.7 * smoothstep(-0.35, 0.65, s)) * ridge(d, c2, 10.0);

  float c3 = 122.0 + 0.3 * xs + 9.0 * sin(xs * 0.033);
  h += (2.3 + 0.6 * sin(xs * 0.06 + 5.0) + 7.0 * smoothstep(-0.2, 0.95, s)) * ridge(d, c3, 22.0);

  // Wind: taut threads barely tremble, finished cloth rolls a little more.
  float loose = 0.12 + 0.88 * smoothstep(uFell - 1.0, uFell + 7.0, d);
  float gust = 0.028 * sin(x * 0.55 - uTime * 0.9 + d * 0.27)
    + 0.085 * smoothstep(18.0, 55.0, d) * sin(x * 0.17 - uTime * 0.55 - d * 0.12);
  h += gust * loose * (1.0 - smoothstep(90.0, 150.0, d));

  vec2 q = vec2(x - uPress.x, d - uPress.y);
  float r = length(q);
  // Kept shallow: at this grazing angle a steeper dip would fold over itself.
  h += uPress.z * (-0.06 * exp(-r * r * 0.4) + 0.01 * sin(r * 2.6 - uTime * 3.0) * exp(-r * r * 0.12));

  return h;
}

void main() {
  // Rows run near to far, so early depth testing skips what the near hills hide.
  float s = -position.x * 2.0;
  float t = 0.5 - position.y;
  float d = uNear + (uFar - uNear) * pow(t, 2.3);
  float x = s * (d * uSpread * 1.1 + 1.6);
  float h = land(x, d);

  float e = 0.15 + d * 0.006;
  float dx = (land(x + e, d) - h) / e;
  float dd = (land(x, d + e) - h) / e;
  // Slopes are exaggerated for light so gentle ridges still model.
  vNormalW = normalize(vec3(-dx * 2.2, 1.0, dd * 2.2));
  vLift = h;
  vWorld = vec3(x, h, -d);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

export const fragmentShader = /* glsl */ `
uniform sampler2D uStripes;
uniform float uThreads;
uniform float uTime;
uniform float uFell;
uniform float uTaken;
uniform vec2 uIntro;
uniform float uCount;
uniform vec4 uPick;
uniform vec3 uWefts[WEFTS];

varying vec3 vWorld;
varying vec3 vNormalW;
varying float vLift;

// Thread pitch and radius, weft pitch.
const float PITCH = 0.2;
const float RADIUS = 0.064;
const float WEFT = 0.36;
const float SETT_SHIFT = 34.0;

const vec3 SUN = vec3(-0.82, 0.46, 0.34);
const vec3 SUN_COLOUR = vec3(1.78, 1.38, 0.96);
const vec3 SKY_FILL = vec3(0.36, 0.5, 0.62);
const vec3 BOUNCE = vec3(0.16, 0.13, 0.09);

float hash(float n) {
  return fract(sin(n * 91.3458) * 47453.5453);
}

float hash2(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float valueNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
    mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x),
    f.y);
}

float lineNoise(float p) {
  float i = floor(p);
  float f = fract(p);
  return mix(hash(i), hash(i + 1.0), f * f * (3.0 - 2.0 * f));
}

// Colour of thread i on the given pick, with a little dye variation.
vec3 dye(float i, float pick) {
  int n = int(uThreads);
  int column = int(mod(i + SETT_SHIFT, uThreads));
  int row = int(mod(i + pick, 2.0));
  vec3 c = texelFetch(uStripes, ivec2(column % n, row), 0).rgb;
  float v = hash(mod(i, 512.0));
  float w = hash(mod(i, 512.0) + 7.7);
  return c * (0.86 + 0.28 * v) * vec3(1.0 + 0.08 * (w - 0.5), 1.0, 1.0 - 0.08 * (w - 0.5));
}

// The pattern repeats every 64 picks, so wrapping the take up keeps its noise precise unseen.
float take() {
  return mod(uTaken, 64.0) * WEFT;
}

// Which pick lies in a row of the cloth. The opening beats lay wide bands while the fell
// advances; after them each beat takes up one row.
float rowPick(float row) {
  float c = (row + 0.5 - 64.0 * floor(uTaken / 64.0)) * WEFT;
  if (c >= uIntro.x) return floor((uIntro.x - c) / WEFT);
  if (c >= uIntro.y) {
    float left = max(1.0 - (uIntro.x - c) / (uIntro.x - uIntro.y), 0.0);
    return floor(INTRO_BEATS * (1.0 - pow(left, 1.0 / INTRO_CURVE)));
  }
  return floor(INTRO_BEATS + (uIntro.y - c) / WEFT);
}

vec3 weftDye(float pick) {
  return uWefts[int(mod(pick + 0.5, float(WEFTS)))];
}

vec3 dyeFar(float u) {
  return texture(uStripes, vec2((u + SETT_SHIFT) / uThreads, 0.5)).rgb;
}

vec3 light(vec3 albedo, vec3 n, vec3 view, float ao) {
  vec3 sun = normalize(SUN);
  float wrapped = clamp((dot(n, sun) + 0.3) / 1.3, 0.0, 1.0);
  vec3 ambient = mix(BOUNCE, SKY_FILL, 0.5 + 0.5 * n.y);
  float rim = pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 3.0);
  // Wool scatters at grazing angles in its own colour, never as a white highlight.
  vec3 fuzz = (albedo * 0.85 + 0.012) * rim * (0.35 + 0.9 * wrapped) * vec3(1.1, 1.0, 0.82);
  return albedo * (SUN_COLOUR * wrapped + ambient) * ao + fuzz * ao;
}

struct Yarn {
  vec3 colour;
  float cover;
};

// Composite a lit yarn behind what is already there.
void under(inout Yarn acc, vec3 colour, float cover) {
  float a = (1.0 - acc.cover) * cover;
  acc.colour += colour * a;
  acc.cover += a;
}

// Bare warp: round twisted yarns lying on the soil, ray cast in cross section.
vec3 warpField(vec2 ground, vec2 slope, vec3 view, float pxX, float detail, float twistDetail) {
  float kx = slope.x;
  float kd = slope.y;
  float reach = 2.0 * RADIUS;
  float from = floor((ground.x - kx * reach) / PITCH);
  float to = floor(ground.x / PITCH);
  float dir = to >= from ? 1.0 : -1.0;
  int cells = int(min(abs(to - from), 3.0)) + 1;
  float len = sqrt(1.0 + kx * kx);
  float aa = max(pxX / len, 0.0008);

  Yarn acc = Yarn(vec3(0.0), 0.0);
  for (int c = 0; c < 6; c++) {
    if (c >= cells || acc.cover > 0.995) break;
    float i = from + dir * float(c);
    float seed = mod(i, 256.0);
    float wander = 0.019 * sin(ground.y * 0.62 + seed * 2.4) + 0.008 * sin(ground.y * 2.3 + seed * 5.1);
    float cx = (i + 0.5) * PITCH + wander;
    float swell = 0.88 + 0.24 * lineNoise(ground.y * 1.7 + seed * 17.0);
    float r = RADIUS * swell;

    float miss = (cx + kx * r - ground.x) / len;
    if (abs(miss) > r * 1.2 + aa) continue;
    float halo = r * 0.16 * valueNoise(vec2(ground.y * 9.0, seed * 3.1 + ground.x * 30.0)) * twistDetail;
    float cover = smoothstep(aa, -aa, abs(miss) - r - halo * 0.6);
    if (cover <= 0.0) continue;

    float g = ground.x - cx;
    float A = 1.0 + kx * kx;
    float B = -2.0 * (kx * g + r);
    float disc = max(B * B - 4.0 * A * g * g, 0.0);
    float y = (-B + sqrt(disc)) / (2.0 * A);
    vec2 q = vec2(g - kx * y, y - r) / r;
    q /= max(length(q), 1.0);
    float along = ground.y - kd * y;

    // Two plies twisting around the yarn.
    float theta = atan(q.x, q.y);
    float phase = along / 0.27 + theta * 0.62 + seed * 0.37;
    float ply = fract(phase);
    float groove = pow(abs(ply * 2.0 - 1.0), 5.0);
    float swellPly = sin(ply * 6.28318);
    float fibre = valueNoise(vec2(theta * 9.0 + phase * 2.0, phase * 16.0 - theta * 3.0 + seed));

    vec3 n = normalize(vec3(q.x, q.y, 0.0));
    n = normalize(n + vec3(0.0, 0.0, -swellPly * 0.55 * twistDetail) + vec3(-q.y, q.x, 0.0) * swellPly * 0.24 * twistDetail);

    vec3 albedo = dye(i, 0.0);
    albedo *= mix(1.0, (0.78 + 0.44 * fibre) * (1.0 - 0.55 * groove), twistDetail);
    float contact = 0.3 + 0.7 * smoothstep(-1.0, 0.35, q.y);
    float neighbour = 1.0 - 0.45 * smoothstep(0.25, 1.0, q.x) * (1.0 - smoothstep(-0.2, 0.9, q.y));
    vec3 lit = light(albedo, n, view, contact * neighbour);
    under(acc, lit, cover);
  }

  // Soil between the threads, with the shadows they throw.
  if (acc.cover > 0.995) return acc.colour / acc.cover;
  float shade = 0.0;
  float near = 0.0;
  vec2 toSun = normalize(vec2(SUN.x, SUN.y));
  float home = floor(ground.x / PITCH);
  for (int c = -1; c <= 1; c++) {
    float i = home + float(c);
    float seed = mod(i, 256.0);
    float cx = (i + 0.5) * PITCH + 0.019 * sin(ground.y * 0.62 + seed * 2.4) + 0.008 * sin(ground.y * 2.3 + seed * 5.1);
    vec2 rel = vec2(cx - ground.x, RADIUS);
    float off = abs(rel.x * toSun.y - rel.y * toSun.x);
    shade = max(shade, 1.0 - smoothstep(RADIUS * 0.55, RADIUS * 1.25, off));
    near = max(near, 1.0 - smoothstep(RADIUS * 0.4, RADIUS * 1.6, abs(cx - ground.x)));
  }
  float grain = valueNoise(vec2(ground.x * 38.0, ground.y * 14.0));
  float clod = valueNoise(vec2(ground.x * 3.3, ground.y * 1.1));
  vec3 soil = mix(vec3(0.016, 0.022, 0.015), vec3(0.075, 0.056, 0.032), clod * 0.75 + (grain - 0.5) * 0.6 * detail);
  soil *= (1.0 - 0.72 * shade) * (1.0 - 0.45 * near);
  soil *= SUN_COLOUR * 0.55 + SKY_FILL;
  under(acc, soil, 1.0);
  return acc.colour;
}

// Finished cloth: warp faced, each thread floating over a pick then diving under the next.
vec3 cloth(vec2 ground, vec2 slope, vec3 view, float fu, float fv) {
  float detailU = 1.0 - smoothstep(0.3, 0.68, fu);
  float detailV = 1.0 - smoothstep(0.16, 0.45, fv);
  vec3 macro = normalize(vNormalW);
  // Once threads are finer than pixels, fall back to the filtered sett.
  vec3 far = vec3(0.0);
  if (detailU < 1.0) {
    vec3 average = mix(dyeFar(ground.x / PITCH) * 0.88, vec3(0.1, 0.075, 0.045), 0.06);
    far = light(average, macro, view, 0.74);
    if (detailU <= 0.0) return far;
  }

  float u = ground.x / PITCH;
  // A step of parallax gives the near cloth some relief.
  float roughQ = fract(u) * 2.0 - 1.0;
  u -= clamp(slope.x, -3.0, 3.0) * sqrt(max(1.0 - roughQ * roughQ, 0.0)) * 0.22 * detailU;

  float i = floor(u);
  float q = fract(u) * 2.0 - 1.0;
  float seed = mod(i, 512.0);
  q = clamp(q * (1.0 + 0.1 * (lineNoise(ground.y * 2.1 + seed * 13.0) - 0.5)), -1.0, 1.0);

  float v = (ground.y - take()) / WEFT + 0.16 * (hash(seed + 3.1) - 0.5);
  float cycle = v * 0.5 + 0.5 * mod(i, 2.0);
  float s = fract(cycle);
  float pick = floor(cycle) * 2.0 + mod(i, 2.0);
  float wave = sin(6.28318 * s);
  float floatUp = smoothstep(-0.95, 0.75, wave);
  float slopeV = cos(6.28318 * s) * (1.0 - 0.55 * floatUp);

  // Floats pinch where they dive, so each reads as a soft lens of wool.
  float lens = clamp(q / (0.76 + 0.24 * floatUp), -1.0, 1.0);
  float dome = sqrt(max(1.0 - lens * lens * 0.94, 0.0));
  float twist = fract(v * 1.25 + q * 1.1 + seed * 0.41);
  float groove = pow(abs(twist * 2.0 - 1.0), 3.0) * detailU * detailV;
  float fibre = detailV > 0.0 ? valueNoise(vec2(q * 7.0 + seed * 5.0, v * 9.0 + q * 4.0)) - 0.5 : 0.0;

  vec3 across = normalize(cross(macro, vec3(0.0, 0.0, 1.0))) * -1.0;
  across *= sign(across.x);
  vec3 away = normalize(cross(macro, across));
  away *= -sign(away.z);
  vec3 n = normalize(macro
    + across * lens * 1.1 * detailU
    + away * (-slopeV * 1.25 + groove * 0.45) * detailV);

  float warpBlend = smoothstep(0.0, 0.3, floatUp + 0.1 * dome);
  // Shader edges get no multisampling, so soften the step to the next thread.
  float seam = 0.5 * smoothstep(1.0 - 2.0 * fu, 1.0, abs(q));
  vec3 warp = mix(dye(i, pick), dye(i + sign(q), pick + 1.0), seam);
  // The weft shows where the warp dives, most in the freshest rows. Its own colour fades with
  // distance from the fell and before rows get finer than pixels, so the stripes keep leading.
  float tint = (1.0 - smoothstep(0.18, 0.42, fv)) * (1.0 - smoothstep(4.0, 15.0, ground.y - uFell));
  vec3 weft = mix(vec3(0.13, 0.095, 0.055), warp, 0.45) * 0.62;
  if (tint > 0.0) weft = mix(weft, weftDye(rowPick(floor(v))) * 0.85, tint);
  float nick = (1.0 - smoothstep(0.12, 0.8, floatUp)) * detailV * tint;
  vec3 albedo = mix(weft, warp, mix(mix(0.86, warpBlend, detailV), 1.0 - nick, tint * detailV));
  float uneven = hash2(vec2(seed, mod(pick, 64.0))) - 0.5;
  albedo *= 1.0 + (fibre * 0.5 + uneven * 0.3) * detailU * detailV - 0.32 * groove;

  float ao = mix(0.82, 0.3 + 0.7 * dome, detailU) * mix(0.78, 0.36 + 0.8 * floatUp, detailV);
  ao = mix(ao, 0.85, nick);
  vec3 near = light(albedo, n, view, ao);

  return mix(far, near, detailU);
}

// One weft yarn lying across the warp, seen nearly side on.
vec4 weftYarn(float ground, float x, float slope, vec3 view, float centre, float height, float radius, vec3 albedo, float pxX, float pxD) {
  float len = sqrt(1.0 + slope * slope);
  float miss = (centre + slope * height - ground) / len;
  float aa = max(pxD / len, 0.0008);
  float cover = smoothstep(aa, -aa, abs(miss) - radius);
  if (cover <= 0.0) return vec4(0.0);
  float g = ground - centre;
  float A = 1.0 + slope * slope;
  float B = -2.0 * (slope * g + height);
  float C = g * g + height * height - radius * radius;
  float y = (-B + sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A);
  vec2 q = vec2(g - slope * y, y - height) / radius;
  q /= max(length(q), 1.0);
  float theta = atan(q.x, q.y);
  float fine = 1.0 - smoothstep(0.04, 0.11, pxX);
  float ply = fract(x / 0.19 + theta * 0.55);
  float groove = pow(abs(ply * 2.0 - 1.0), 6.0) * fine;
  vec3 n = normalize(vec3(sin(ply * 6.28318) * 0.2 * fine, q.y, -q.x));
  albedo *= 1.0 - 0.25 * groove + 0.3 * (valueNoise(vec2(x * 26.0, theta * 6.0)) - 0.5) * fine;
  float ao = 0.45 + 0.55 * smoothstep(-0.9, 0.5, q.y);
  return vec4(light(albedo, n, view, ao), cover);
}

vec3 toSrgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}

void main() {
  float d = -vWorld.z;
  vec3 toEye = cameraPosition - vWorld;
  vec3 view = normalize(toEye);
  // The ray against the local ground plane, so yarns stay upright on slopes.
  vec3 n0 = normalize(vec3(vNormalW.x / 2.2, vNormalW.y, vNormalW.z / 2.2));
  float above = max(dot(view, n0), 0.035);
  vec2 slope = vec2(clamp(-view.x / above, -5.0, 5.0), view.z / above);

  // Far hills drift sideways a little, so the stripes read as draped cloth.
  float drape = smoothstep(24.0, 90.0, d) * (1.9 * sin(d * 0.043 + 0.6) + 0.8 * sin(d * 0.011 * 9.0 + vWorld.x * 0.05));
  vec2 ground = vec2(vWorld.x + drape, d);

  float u = ground.x / PITCH;
  float fu = fwidth(u);
  float v = d / WEFT;
  float fv = fwidth(v);
  float pxX = fwidth(vWorld.x);
  float pxD = fwidth(d);
  vec3 base = dyeFar(u);

  float wobble = 0.22 * (lineNoise(vWorld.x * 0.9 + 3.0) - 0.5) + 0.07 * (lineNoise(floor(u) * 1.7) - 0.5);
  float fell = uFell + wobble;

  float zone = smoothstep(-max(pxD, 0.02), max(pxD, 0.02), d - fell);
  vec3 colour = vec3(0.0);
  if (zone > 0.0) colour = cloth(ground, slope, view, fu, fv) * zone;
  if (zone < 1.0) {
    float detail = 1.0 - smoothstep(0.3, 0.72, fu);
    float twistDetail = (1.0 - smoothstep(0.08, 0.3, fu)) * (1.0 - smoothstep(0.35, 0.9, pxD / 0.27));
    vec3 near = vec3(0.0);
    if (detail > 0.0) near = warpField(ground, slope, view, pxX, detail, twistDetail);
    // Filtered sett, shifted to where the round yarns appear, so the two never ghost.
    if (detail < 1.0) {
      near = mix(light(dyeFar(u - slope.x * RADIUS / PITCH), vec3(0.0, 1.0, 0.0), view, 0.55), near, detail);
    }
    colour += near * (1.0 - zone);
  }

  // Everything at the fell is confined to a strip around it on the low ground.
  if (abs(d - fell) <= 3.5 && vLift <= 0.6) {
    // The last pick, beaten in: every other end wraps over it, so the front of the cloth has
    // thickness and still shows the colour of the thread.
    vec3 thread = weftDye(rowPick(floor((uFell - take()) / WEFT + 0.5)));
    float wrap = smoothstep(0.35, 0.9, sin(3.14159 * u + 0.8));
    vec3 edgeAlbedo = mix(thread * 0.9, dye(floor(u), 0.0) * 0.9, wrap);
    edgeAlbedo = mix(mix(thread * 0.6, base, 0.5), edgeAlbedo, 1.0 - smoothstep(0.22, 0.6, fu));
    vec4 edge = weftYarn(d, vWorld.x, slope.y, view, fell + 0.03, 0.055 + 0.012 * sin(3.14159 * u), 0.062, edgeAlbedo, pxX, pxD);
    colour = mix(colour, edge.rgb, edge.a);
    // Its shadow on the bare warp in front.
    colour *= 1.0 - 0.45 * smoothstep(0.9, 0.0, fell - d) * step(d, fell) * (1.0 - edge.a);

    // The newest pick, crossing in alternating directions and woven through the shed.
    if (uPick.w > 0.0) {
      float across = clamp(vWorld.x / (d * 0.62 + 1.0) * 0.5 + 0.5, 0.0, 1.0);
      float travelled = uPick.z > 0.0 ? across : 1.0 - across;
      float head = uPick.y * 1.12 - 0.06;
      float laid = smoothstep(head + 0.012, head - 0.012, travelled);
      float shed = abs(sin(3.14159 * (u * 0.5)));
      float height = 0.11 + 0.03 * shed;
      // The end still being laid hangs a little toward the camera.
      float centre = uPick.x + 0.02 * sin(vWorld.x * 0.9) - 0.3 * (1.0 - smoothstep(0.0, 0.25, head - travelled)) * step(uPick.y, 0.999);
      vec4 pickYarn = weftYarn(d, vWorld.x, slope.y, view, centre, height, 0.04, weftDye(uCount), pxX, pxD);
      laid *= uPick.w;
      colour *= 1.0 - 0.4 * laid * smoothstep(0.4, 0.0, abs(d - centre - 0.25));
      colour = mix(colour, pickYarn.rgb, pickYarn.a * laid);
    }
  }

  // Slow cloud shadows and dye lots give the distance its fields.
  float shadow = 0.0;
  if (d > 20.0) {
    float cloud = valueNoise(vec2(vWorld.x * 0.028 - uTime * 0.018, d * 0.036 + 7.0));
    shadow = smoothstep(0.4, 0.66, cloud) * smoothstep(20.0, 40.0, d);
  }
  colour *= mix(vec3(1.08, 1.04, 0.96), vec3(0.66, 0.78, 0.8), shadow);
  if (d > 18.0) {
    colour *= 1.0 + 0.22 * (valueNoise(vec2(floor((vWorld.x + drape) * 0.55) * 7.3, d * 0.06)) - 0.5) * smoothstep(18.0, 40.0, d);
  }
  if (d > 40.0) {
    colour *= 1.0 + 0.55 * (valueNoise(vec2(vWorld.x * 0.045, d * 0.11 + vWorld.x * 0.02)) - 0.5) * smoothstep(40.0, 70.0, d);
  }

  // Aerial perspective, thicker in the valleys so the ridges separate.
  // The low sun warms the haze on its side and keeps the sky behind the copy quiet.
  float sunward = smoothstep(0.5, -0.8, vWorld.x / (d * 0.55 + 1.0));
  vec3 hazeColour = mix(vec3(0.68, 0.765, 0.765), vec3(0.8, 0.79, 0.69), sunward);
  float reach = max(d - 28.0, 0.0);
  float low = 1.0 - smoothstep(-0.2, 3.6, vLift);
  float haze = 1.0 - exp(-reach * (0.004 + 0.0052 * low));
  colour = mix(colour, hazeColour, clamp(haze, 0.0, 1.0));
  float alpha = 1.0 - smoothstep(105.0, 185.0, d);

  // Soft shoulder so undyed wool keeps its texture in full sun.
  colour = mix(colour, 0.45 + 0.35 * (1.0 - exp(-(colour - 0.45) / 0.35)), step(0.45, colour));
  vec3 srgb = toSrgb(clamp(colour, 0.0, 1.0));
  srgb += (hash2(gl_FragCoord.xy) - 0.5) / 255.0;
  gl_FragColor = vec4(srgb * alpha, alpha);
}
`;
