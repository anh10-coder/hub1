/* =========================================================================
   STUDY HUB — SHARED BACKGROUND THEME ENGINES & ZERO-LAG SWITCHER
   3 Themes: Hồ Trăng (shinkai 2D), Địa hình (topography WebGL2), Sợi sáng (fibers WebGL2)
   ========================================================================= */
var STUDYHUB_THEME_META = {
  shinkai:    { color: "#081120" },
  topography: { color: "#040712" },
  fibers:     { color: "#05060b" },
  cr7:        { color: "#050507" }
};
window.STUDYHUB_THEME_META = STUDYHUB_THEME_META;

var currentTheme = "shinkai";
window.currentTheme = currentTheme;

function setTheme(themeName, savePref) {
  if (themeName === "seastorm") themeName = "cr7";
  if (!STUDYHUB_THEME_META[themeName]) themeName = "shinkai";
  currentTheme = themeName;
  window.currentTheme = themeName;
  var meta = STUDYHUB_THEME_META[themeName];

  document.documentElement.setAttribute("data-theme", themeName);
  var metaColorEl = document.getElementById("metaThemeColor");
  if (metaColorEl) metaColorEl.setAttribute("content", meta.color);

  var swatches = document.querySelectorAll(".theme-swatch[data-theme-pick]");
  for (var i = 0; i < swatches.length; i++) {
    swatches[i].classList.toggle("active", swatches[i].getAttribute("data-theme-pick") === themeName);
  }
  var hubBtns = document.querySelectorAll("[data-hub-theme]");
  for (var j = 0; j < hubBtns.length; j++) {
    hubBtns[j].classList.toggle("active", hubBtns[j].getAttribute("data-hub-theme") === themeName);
  }

  if ((window.__STUDYHUB_EMBED === true || /[?&]embed=1(?:&|$)/.test(window.location.search))) {
    if (savePref !== false) { try { localStorage.setItem("studyhub_theme_v1", themeName); } catch (e) {} }
    return;
  }
  if (themeName === "topography" && typeof window.wakeTopographyTheme === "function") {
    window.wakeTopographyTheme(false);
  }
  if (themeName === "fibers" && typeof window.wakeGhostFibersTheme === "function") {
    window.wakeGhostFibersTheme(false);
  }
  if (typeof window.syncShinkaiTheme === "function") {
    window.syncShinkaiTheme(themeName === "shinkai");
  }
  if (typeof window.syncCr7Theme === "function") {
    window.syncCr7Theme(themeName === "cr7");
  }

  if (savePref !== false) {
    try {
      localStorage.setItem("studyhub_theme_v1", themeName);
    } catch (e) {}
  }
}
window.setTheme = setTheme;

function initStudyHubTheme() {
  var urlTheme = "";
  try { urlTheme = new URLSearchParams(window.location.search).get("theme") || ""; } catch (e) {}
  var savedTheme = "";
  try {
    savedTheme = localStorage.getItem("studyhub_theme_v1")
      || localStorage.getItem("hoa12_polymer_chuanbo_112_v15_theme")
      || "";
  } catch (e) {}
  if (urlTheme === "seastorm") urlTheme = "cr7";
  if (savedTheme === "seastorm") savedTheme = "cr7";
  var chosen = (urlTheme && STUDYHUB_THEME_META[urlTheme])
    ? urlTheme
    : ((savedTheme && STUDYHUB_THEME_META[savedTheme]) ? savedTheme : "shinkai");
  setTheme(chosen, false);
}
window.initStudyHubTheme = initStudyHubTheme;

    /* =========================================================================
       EXACT WEBGL2 TOPOGRAPHY ENGINE (PORTED 1:1 FROM USER TOPOGRAPHY.JSX)
       Props: color="#4f7cff", lineCount=22, lineWidth=1.2, elevation=1,
       foreground=0.2, tilt=32, speed=0.25, direction="forward", glow=0.6,
       depthOfField=0.4, fog=0.35, hoverEffect="lift", clickEffect="pulse"
       ========================================================================= */
    (function mountTopographyTheme() {
      const container = document.getElementById("topoStage");
      const canvas = document.getElementById("topoCanvas");
      if (!container || !canvas) return;

      const FOV = 0.32;
      const ORBIT = 9;
      const NEAR = 0.05;
      const FAR = 160;
      const HEIGHT = 1.7;
      const FREQUENCY = 0.45;
      const INTRO_SECONDS = 2.8;
      const MAX_PULSES = 4;
      const BLOOM_LEVELS = 4;
      const SCULPT_SIZE = 256;
      const SCULPT_SPAN = 48;
      const MAX_CELLS = 85000;
      const SUN = [-0.81, 0.58, -0.02];
      const DIRECTIONS = { forward: [0, 1], backward: [0, -1], left: [-1, 0], right: [1, 0] };
      const MARKER_SPACING = 1.25;

      const settings = {
        color: "#4f7cff",
        lineCount: 22,
        lineWidth: 1.2,
        majorLines: true,
        elevation: 1,
        foreground: 0.2,
        scale: 1,
        detail: 0.35,
        tilt: 32,
        speed: 0.25,
        direction: DIRECTIONS.forward,
        morph: 0.2,
        glow: 0.6,
        depthOfField: 0.4,
        fog: 0.35,
        brightness: 1,
        opacity: 1,
        mouseInteraction: true,
        hoverEffect: "lift",
        mouseRadius: 1,
        mouseStrength: 0.6,
        trail: 0.3,
        parallax: 0.5,
        clickEffect: "pulse",
        markers: -1,
        glitch: 0,
        intro: true,
        lightMode: false,
        dpr: undefined
      };

      const COMMON = `
precision highp float;
precision highp int;

uniform float uFrequency;
uniform vec2 uMorph;
uniform sampler2D uSculpt;
uniform float uSculptOn;
uniform vec4 uPulses[${MAX_PULSES}];
uniform vec3 uEye;
uniform vec3 uForward;
uniform vec3 uNear;

uint lattice(ivec2 p) {
  uvec2 q = uvec2(p + 1073741824);
  uint h = q.x * 2654435761u + q.y * 2246822519u;
  h = (h ^ (h >> 15u)) * 739982445u;
  h = (h ^ (h >> 12u)) * 695872825u;
  return h ^ (h >> 15u);
}

float corner(ivec2 c, vec2 f) {
  uint h = lattice(c);
  vec2 g = vec2(float(h & 65535u), float(h >> 16u)) / 32767.5 - 1.0;
  return dot(g, f);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = p - i;
  ivec2 c = ivec2(i);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = corner(c, f);
  float b = corner(c + ivec2(1, 0), f - vec2(1.0, 0.0));
  float d = corner(c + ivec2(0, 1), f - vec2(0.0, 1.0));
  float e = corner(c + ivec2(1, 1), f - vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(d, e, u.x), u.y);
}

vec2 octave(vec2 p, vec2 shift) {
  return vec2(1.6 * p.x - 1.2 * p.y, 1.2 * p.x + 1.6 * p.y) + shift;
}

float relief(vec2 t) {
  vec2 p = t * uFrequency;
  vec2 w = vec2(noise(p * 0.42 + uMorph), noise(p * 0.42 - uMorph.yx + vec2(5.2, 1.3)));
  p += w * 0.8;
  float n = noise(p) * 0.55;
  p = octave(p, vec2(7.1, 3.7));
  n += noise(p) * 0.15;
  p = octave(p, vec2(1.9, 8.3));
  n += noise(p) * 0.04;
  float s = log(1.0 + exp(7.0 * (3.0 * n + 0.05))) / 7.0;
  return s * s * 1.4 + 0.1 * n;
}

float swell(vec2 t) {
  float lift = 0.0;
  for (int i = 0; i < ${MAX_PULSES}; i++) {
    vec4 p = uPulses[i];
    if (p.w <= 0.0) continue;
    float x = (length(t - p.xy) - p.z) / (0.28 + p.z * 0.05);
    lift += exp(-x * x) * p.w;
  }
  return lift;
}

vec4 sculpted(vec2 t) {
  return uSculptOn > 0.5 ? textureLod(uSculpt, t / ${SCULPT_SPAN}.0, 0.0) : vec4(0.0);
}

float settle(vec2 world) {
  float depth = dot(vec3(world.x, 0.0, world.y) - uEye, uForward);
  float x = clamp((depth - uNear.x) / max(uNear.y - uNear.x, 1e-3), 0.0, 1.0);
  return mix(uNear.z, 1.0, x * x * x * (x * (x * 6.0 - 15.0) + 10.0));
}
`;

      const FIELD = `#version 300 es
${COMMON}
uniform ivec2 uBase;
uniform float uCell;
uniform float uDetail;
layout(location = 0) out vec4 outField;
layout(location = 1) out vec4 outHeight;

void main() {
  vec2 t = vec2(uBase + ivec2(gl_FragCoord.xy)) * uCell;
  vec4 carved = sculpted(t);
  float ring = swell(t);
  float ground = relief(t) + carved.r + ring * 0.14;
  vec2 dp = t * uFrequency * 5.0 + vec2(13.1, 4.7);
  float fine = noise(dp) * 0.6 + noise(octave(dp, vec2(2.3, 6.1))) * 0.3;
  outField = vec4(carved.g, ring, ground, carved.r);
  outHeight = vec4(ground + uDetail * 0.1 * fine, 0.0, 0.0, 1.0);
}`;

      const terrainVertex = baked => `#version 300 es
#define BAKED ${baked ? 1 : 0}
${COMMON}
uniform sampler2D uField;
uniform ivec2 uOrigin;
uniform ivec2 uCamCell;
uniform vec2 uCamFrac;
uniform float uCell;
uniform int uStride;
uniform float uHeight;
uniform mat4 uViewProj;
out vec2 vTexel;
out vec2 vTerrain;
out float vDepth;
out float vLift;
out vec3 vNormal;

float ground(vec2 t) {
  return relief(t) + swell(t) * 0.14;
}

void main() {
  ivec2 step = ivec2(gl_VertexID >> 1, gl_InstanceID + (gl_VertexID & 1)) * uStride;
  ivec2 local = uOrigin + step;
  vec2 terrain = vec2(local + uCamCell) * uCell;
  vec2 world = vec2(local) * uCell - uCamFrac;
  float k = settle(world);
#if BAKED
  ivec2 texel = step + 2;
  vec4 c = texelFetch(uField, texel, 0);
  vec4 l = texelFetch(uField, texel - ivec2(1, 0), 0);
  vec4 r = texelFetch(uField, texel + ivec2(1, 0), 0);
  vec4 d = texelFetch(uField, texel - ivec2(0, 1), 0);
  vec4 u = texelFetch(uField, texel + ivec2(0, 1), 0);
  float h = (c.b - c.a) * k + c.a;
  float dx = (l.b - l.a - r.b + r.a) * k + l.a - r.a;
  float dz = (d.b - d.a - u.b + u.a) * k + d.a - u.a;
  vNormal = vec3(dx * uHeight / (2.0 * uCell), 1.0, dz * uHeight / (2.0 * uCell));
  vTexel = vec2(texel) + 0.5;
#else
  float h = ground(terrain) * k;
  float hx = ground(terrain + vec2(0.04, 0.0)) * k;
  float hz = ground(terrain + vec2(0.0, 0.04)) * k;
  vNormal = vec3((h - hx) * uHeight / 0.04, 1.0, (h - hz) * uHeight / 0.04);
  vTexel = vec2(0.0);
#endif
  vec4 clip = uViewProj * vec4(world.x, h * uHeight, world.y, 1.0);
  gl_Position = clip;
  vTerrain = terrain;
  vDepth = clip.w;
  vLift = h * uHeight;
}`;

      const terrainFragment = baked => `#version 300 es
#define BAKED ${baked ? 1 : 0}
${COMMON}
uniform sampler2D uField;
uniform highp sampler2D uHeightField;
uniform float uDetail;
uniform float uLines;
uniform float uLineWidth;
uniform float uMajor;
uniform vec3 uColor;
uniform float uBrightness;
uniform vec2 uFade;
uniform vec3 uFocus;
uniform vec4 uHeat;
uniform vec4 uLamp;
uniform vec4 uTrace;
uniform vec3 uSun;
uniform float uRefDepth;
uniform float uReveal;
uniform float uLightMode;
uniform float uOpacity;
uniform vec4 uGlitch[3];
uniform float uGlitchSeed;
uniform float uPixel;
in vec2 vTexel;
in vec2 vTerrain;
in float vDepth;
in float vLift;
in vec3 vNormal;
out vec4 outColor;

float smoother(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

float stroke(float dist, float width, float soft, float density, float crowd) {
  float cover = max(0.0, min(min(width, soft), 0.5 * (width + soft) - dist)) / soft;
  return mix(cover, min(width * density, 1.0) * 0.6, crowd);
}

float sampleHeight(vec2 coord, out vec2 slope) {
  vec2 u = coord - 0.5;
  vec2 i = floor(u + 0.5);
  vec2 f = u - i;
  vec3 wx = vec3(0.5 * (0.5 - f.x) * (0.5 - f.x), 0.75 - f.x * f.x, 0.5 * (0.5 + f.x) * (0.5 + f.x));
  vec3 wy = vec3(0.5 * (0.5 - f.y) * (0.5 - f.y), 0.75 - f.y * f.y, 0.5 * (0.5 + f.y) * (0.5 + f.y));
  vec3 dx = vec3(f.x - 0.5, -2.0 * f.x, 0.5 + f.x);
  vec3 dy = vec3(f.y - 0.5, -2.0 * f.y, 0.5 + f.y);
  ivec2 base = ivec2(i) - 1;
  float total = 0.0;
  slope = vec2(0.0);
  for (int y = 0; y < 3; y++) {
    float a = texelFetch(uHeightField, base + ivec2(0, y), 0).r;
    float b = texelFetch(uHeightField, base + ivec2(1, y), 0).r;
    float c = texelFetch(uHeightField, base + ivec2(2, y), 0).r;
    float row = a * wx.x + b * wx.y + c * wx.z;
    total += row * wy[y];
    slope += vec2((a * dx.x + b * dx.y + c * dx.z) * wy[y], row * dy[y]);
  }
  return total;
}

void main() {
  float py = gl_FragCoord.y / uPixel;
  float shift = 0.0;
  float split = 0.0;
  for (int i = 0; i < 3; i++) {
    if (py >= uGlitch[i].x && py < uGlitch[i].y) {
      shift = uGlitch[i].z * uPixel;
      split = uGlitch[i].w * uPixel;
    }
  }
  vec2 spot = vTerrain - dFdx(vTerrain) * shift;
#if BAKED
  vec2 ex = dFdx(vTexel);
  vec2 ey = dFdy(vTexel);
  vec2 coord = vTexel - ex * shift;
  vec2 slope;
  float h = sampleHeight(coord, slope);
  vec4 field = texture(uField, coord / vec2(textureSize(uField, 0)));
  float trail = field.r;
  float ring = field.g;
  float gx = dot(slope, ex) * uLines;
  float gy = dot(slope, ey) * uLines;
#else
  vec2 dp = spot * uFrequency * 5.0 + vec2(13.1, 4.7);
  float ring = swell(spot);
  float h = relief(spot) + ring * 0.14 + uDetail * 0.1 * (noise(dp) * 0.6 + noise(octave(dp, vec2(2.3, 6.1))) * 0.3);
  float trail = 0.0;
  float gx = dFdx(h) * uLines;
  float gy = dFdy(h) * uLines;
#endif

  float lc = h * uLines + 0.5;
  float density = max(sqrt(gx * gx + gy * gy), 1e-5);
  float dist = abs(fract(lc + 0.5) - 0.5) / density;
  float major = uMajor * (1.0 - step(0.5, mod(floor(lc + 0.5), 5.0)));

  vec2 hd = spot - uHeat.xy;
  float heat = exp(-dot(hd, hd) / (uHeat.z * uHeat.z)) * uHeat.w + trail * 0.6;
  float energy = heat + ring;

  float depth = max(vDepth, 0.01);
  float persp = clamp(sqrt(uRefDepth / depth), 0.6, 1.6);
  float width = uLineWidth * persp * (1.0 + 0.6 * major) * (1.0 + 0.45 * min(energy, 1.5));
  float soft = 1.0 + min(uFocus.y * abs(1.0 - uFocus.x / depth), uFocus.z);
  float crowd = smoothstep(0.3, 0.75, density * max(width, soft));
  float cover = stroke(dist, width, soft, density, crowd);
  vec3 cover3 = vec3(cover);
  if (split > 0.0) {
    float offset = split * density;
    cover3.r = stroke(abs(fract(lc + offset + 0.5) - 0.5) / density, width, soft, density, crowd);
    cover3.b = stroke(abs(fract(lc - offset + 0.5) - 0.5) / density, width, soft, density, crowd);
    vec2 block = floor(vec2(gl_FragCoord.x / (uPixel * 26.0), py / 5.0)) + uGlitchSeed * 71.0;
    float drop = fract(sin(dot(block, vec2(12.9898, 78.233))) * 43758.5453);
    cover3 *= drop > 0.82 ? 0.1 : 1.2;
  }

  vec3 normal = normalize(vNormal);
  float sun = clamp(dot(normal, uSun), 0.0, 1.0);
  vec3 toLamp = uLamp.xyz - vec3(vTerrain.x, vLift, vTerrain.y);
  float lampDistance = length(toLamp);
  float lamp = clamp(dot(normal, toLamp / max(lampDistance, 1e-3)), 0.0, 1.0) * uLamp.w / (1.0 + lampDistance * lampDistance * 0.9);
  float level = mix(0.45, 1.05, smoothstep(0.0, 1.1, h)) * mix(0.35, 1.25, sun * sun) * (1.0 + 0.6 * major);
  level += heat * 1.4 + ring * 3.0 + lamp * 1.2;

  float fade = 1.0 - smoother((depth - uFade.x) / max(uFade.y - uFade.x, 1e-3));
  vec3 light = cover3 * level;

  if (uTrace.y > 0.0) {
    float traceWidth = uLineWidth * persp * 1.8;
    float trace = stroke(abs(h - uTrace.x) * uLines / density, traceWidth, soft, density, crowd);
    vec2 td = spot - uTrace.zw;
    light += trace * uTrace.y * mix(0.35, 1.0, exp(-dot(td, td) / 20.0)) * 2.6;
  }
  light *= fade * uBrightness * uReveal;

  if (uLightMode > 0.5) {
    float ink = (1.0 - exp(-max(max(light.r, light.g), light.b) * 1.8)) * 0.92 * uOpacity;
    outColor = vec4(uColor * ink, ink);
    return;
  }

  vec3 color = 1.0 - exp(-uColor * light * 1.8);
  float top = max(max(color.r, color.g), color.b);
  float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  color = max(color + dither / 255.0 * step(0.002, top), 0.0);
  outColor = vec4(color, max(max(color.r, color.g), color.b)) * uOpacity;
}`;

      const MARKER_VERTEX = `#version 300 es
${COMMON}
uniform ivec2 uOrigin;
uniform ivec2 uCamCell;
uniform vec2 uCamFrac;
uniform float uSpacing;
uniform int uColumns;
uniform float uHeight;
uniform mat4 uViewProj;
uniform vec2 uView;
uniform float uSize;
uniform float uRefDepth;
uniform vec4 uHeat;
uniform float uTime;
uniform vec4 uGlitch[3];
uniform float uPixel;
out vec2 vCorner;
out float vSize;
out float vGlow;
out float vFrame;
out float vDepth;

void main() {
  ivec2 local = uOrigin + ivec2(gl_InstanceID % uColumns, gl_InstanceID / uColumns);
  ivec2 id = local + uCamCell;
  vec2 terrain = vec2(id) * uSpacing;
  vec2 world = vec2(local) * uSpacing - uCamFrac;
  float ring = swell(terrain);
  float h = (relief(terrain) + ring * 0.14) * settle(world) + sculpted(terrain).r;
  vec4 clip = uViewProj * vec4(world.x, h * uHeight + 0.05, world.y, 1.0);
  uint seed = lattice(id + ivec2(911, 377));
  float a = float(seed & 1023u) / 1023.0;
  float b = float((seed >> 10u) & 1023u) / 1023.0;
  vec2 hd = terrain - uHeat.xy;
  float heat = exp(-dot(hd, hd) / (uHeat.z * uHeat.z)) * uHeat.w;
  float blink = step(0.92, a) * (0.5 + 0.5 * sin(uTime * (1.4 + b * 2.2) + b * 40.0));
  float size = uSize * clamp(sqrt(uRefDepth / max(clip.w, 0.01)), 0.6, 1.3) * (1.0 + 0.4 * heat + 0.35 * blink);
  float frame = max(smoothstep(0.55, 0.95, blink), smoothstep(0.3, 0.8, heat));
  vec2 corner = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec2 offset = corner * (size * (frame > 0.001 ? 2.6 : 1.0) + 1.5);
  float py = (clip.y / clip.w * 0.5 + 0.5) * uView.y / uPixel;
  float shift = 0.0;
  for (int i = 0; i < 3; i++) {
    if (py >= uGlitch[i].x && py < uGlitch[i].y) shift = uGlitch[i].z;
  }
  clip.xy += (offset + vec2(shift * uPixel, 0.0)) / uView * 2.0 * clip.w;
  gl_Position = clip;
  vCorner = offset;
  vSize = size;
  vFrame = frame;
  vGlow = 0.5 + 0.4 * b + blink * 0.9 + heat * 1.8 + ring * 3.0;
  vDepth = clip.w;
}`;

      const MARKER_FRAGMENT = `#version 300 es
precision highp float;
uniform vec3 uColor;
uniform vec2 uFade;
uniform float uReveal;
uniform float uBrightness;
uniform float uLightMode;
uniform float uOpacity;
uniform float uStyle;
uniform float uPixel;
in vec2 vCorner;
in float vSize;
in float vGlow;
in float vFrame;
in float vDepth;
out vec4 outColor;

float smoother(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

void main() {
  vec2 a = abs(vCorner);
  float cover;
  if (uStyle < 0.5) {
    float thick = max(0.6 * uPixel, 0.5);
    float across = clamp(vSize - a.x + 0.5, 0.0, 1.0) * clamp(thick - a.y + 0.5, 0.0, 1.0);
    float down = clamp(vSize - a.y + 0.5, 0.0, 1.0) * clamp(thick - a.x + 0.5, 0.0, 1.0);
    cover = max(across, down);
  } else {
    cover = clamp(vSize * 0.42 - length(vCorner) + 0.5, 0.0, 1.0);
  }
  if (vFrame > 0.001) {
    float edge = vSize * 2.3;
    float reach = edge * 0.45;
    float line = max(0.5 * uPixel, 0.5);
    float sides = clamp(line - abs(a.x - edge) + 0.5, 0.0, 1.0) * clamp(a.y - edge + reach + 0.5, 0.0, 1.0) * clamp(edge + line - a.y + 0.5, 0.0, 1.0);
    float caps = clamp(line - abs(a.y - edge) + 0.5, 0.0, 1.0) * clamp(a.x - edge + reach + 0.5, 0.0, 1.0) * clamp(edge + line - a.x + 0.5, 0.0, 1.0);
    cover = max(cover, max(sides, caps) * vFrame * 0.8);
  }
  float fade = 1.0 - smoother((vDepth - uFade.x) / max(uFade.y - uFade.x, 1e-3));
  float light = cover * vGlow * fade * fade * uReveal * uBrightness;
  if (uLightMode > 0.5) {
    float ink = (1.0 - exp(-light * 1.8)) * 0.92 * uOpacity;
    outColor = vec4(uColor * ink, ink);
    return;
  }
  vec3 color = 1.0 - exp(-uColor * light * 1.8);
  outColor = vec4(color, max(max(color.r, color.g), color.b)) * uOpacity;
}`;

      const FULLSCREEN = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

      const SCULPT = `#version 300 es
precision highp float;
uniform sampler2D uPrevious;
uniform vec4 uSegment;
uniform vec4 uBrush;
uniform vec4 uBurst;
uniform vec2 uDecay;
out vec4 outColor;

vec2 wrapped(vec2 d) {
  return d - ${SCULPT_SPAN}.0 * floor(d / ${SCULPT_SPAN}.0 + 0.5);
}

void main() {
  vec4 previous = texelFetch(uPrevious, ivec2(gl_FragCoord.xy), 0);
  vec2 t = gl_FragCoord.xy / ${SCULPT_SIZE}.0 * ${SCULPT_SPAN}.0;
  vec2 a = wrapped(t - uSegment.xy);
  vec2 ab = uSegment.zw - uSegment.xy;
  float k = clamp(dot(a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  vec2 d = a - ab * k;
  float g = exp(-dot(d, d) / (uBrush.x * uBrush.x)) * uBrush.w;
  float height = previous.r * uDecay.x;
  height += (uBrush.y - height) * g * uBrush.z;
  float heat = previous.g * uDecay.y;
  heat += (1.0 - heat) * g * uBrush.z;
  vec2 b = wrapped(t - uBurst.xy);
  height += uBurst.w * exp(-dot(b, b) / (uBurst.z * uBurst.z));
  outColor = vec4(height, heat, 0.0, 1.0);
}`;

      const DOWNSAMPLE = `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uTarget;
uniform vec2 uTexel;
out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy / uTarget;
  vec4 color = texture(uSource, uv - uTexel);
  color += texture(uSource, uv + uTexel);
  color += texture(uSource, uv + vec2(uTexel.x, -uTexel.y));
  color += texture(uSource, uv + vec2(-uTexel.x, uTexel.y));
  outColor = min(color * 0.25, vec4(1.0));
}`;

      const BLUR = `#version 300 es
precision highp float;
uniform sampler2D uSource;
uniform vec2 uTarget;
uniform vec2 uStep;
out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy / uTarget;
  vec4 color = texture(uSource, uv) * 0.181862;
  color += (texture(uSource, uv + uStep * 1.423135) + texture(uSource, uv - uStep * 1.423135)) * 0.284316;
  color += (texture(uSource, uv + uStep * 3.326702) + texture(uSource, uv - uStep * 3.326702)) * 0.106598;
  color += (texture(uSource, uv + uStep * 5.242989) + texture(uSource, uv - uStep * 5.242989)) * 0.018156;
  outColor = color;
}`;

      const COMPOSITE = `#version 300 es
precision highp float;
uniform sampler2D uBloom0;
uniform sampler2D uBloom1;
uniform sampler2D uBloom2;
uniform sampler2D uBloom3;
uniform vec2 uView;
uniform float uGlow;
uniform float uLightMode;
out vec4 outColor;

void main() {
  vec2 uv = gl_FragCoord.xy / uView;
  vec4 halo = texture(uBloom0, uv) * 0.4;
  halo += texture(uBloom1, uv) * 0.3;
  halo += texture(uBloom2, uv) * 0.2;
  halo += texture(uBloom3, uv) * 0.1;
  if (uLightMode > 0.5) {
    outColor = halo * uGlow * 0.35;
    return;
  }
  vec3 color = halo.rgb * uGlow * 1.6;
  color = color / (1.0 + color);
  outColor = vec4(color, max(max(color.r, color.g), color.b));
}`;

      const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
      const smoother = x => {
        const t = clamp(x, 0, 1);
        return t * t * t * (t * (t * 6 - 15) + 10);
      };
      const lattice = (x, y) => {
        let h = (Math.imul(x + 1073741824, 2654435761) + Math.imul(y + 1073741824, 2246822519)) >>> 0;
        h = Math.imul(h ^ (h >>> 15), 739982445) >>> 0;
        h = Math.imul(h ^ (h >>> 12), 695872825) >>> 0;
        return (h ^ (h >>> 15)) >>> 0;
      };
      const corner = (cx, cy, fx, fy) => {
        const h = lattice(cx, cy);
        return ((h & 65535) / 32767.5 - 1) * fx + ((h >>> 16) / 32767.5 - 1) * fy;
      };
      const noise = (x, y) => {
        const ix = Math.floor(x), iy = Math.floor(y);
        const fx = x - ix, fy = y - iy;
        const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
        const uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
        const a = corner(ix, iy, fx, fy);
        const b = corner(ix + 1, iy, fx - 1, fy);
        const d = corner(ix, iy + 1, fx, fy - 1);
        const e = corner(ix + 1, iy + 1, fx - 1, fy - 1);
        const top = a + (b - a) * ux;
        return top + (d + (e - d) * ux - top) * uy;
      };
      const relief = (tx, tz, frequency, morphX, morphZ) => {
        let px = tx * frequency, pz = tz * frequency;
        const wx = noise(px * 0.42 + morphX, pz * 0.42 + morphZ);
        const wz = noise(px * 0.42 - morphZ + 5.2, pz * 0.42 - morphX + 1.3);
        px += wx * 0.8; pz += wz * 0.8;
        let n = noise(px, pz) * 0.55;
        const qx = 1.6 * px - 1.2 * pz + 7.1;
        const qz = 1.2 * px + 1.6 * pz + 3.7;
        n += noise(qx, qz) * 0.15;
        n += noise(1.6 * qx - 1.2 * qz + 1.9, 1.2 * qx + 1.6 * qz + 8.3) * 0.04;
        const s = Math.log(1 + Math.exp(7 * (3 * n + 0.05))) / 7;
        return s * s * 1.4 + 0.1 * n;
      };
      const fineDetail = (tx, tz, frequency) => {
        const px = tx * frequency * 5 + 13.1, pz = tz * frequency * 5 + 4.7;
        return noise(px, pz) * 0.6 + noise(1.6 * px - 1.2 * pz + 2.3, 1.2 * px + 1.6 * pz + 6.1) * 0.3;
      };
      const compile = (gl, type, source) => {
        const shader = gl.createShader(type);
        if (!shader) return null;
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        return shader;
      };
      const link = (gl, vertexSource, fragmentSource) => {
        const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource);
        const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource);
        const program = gl.createProgram();
        if (!vertex || !fragment || !program) return null;
        gl.attachShader(program, vertex);
        gl.attachShader(program, fragment);
        gl.linkProgram(program);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        return { program, uniforms: {} };
      };
      const resolve = (gl, item) => {
        if (!gl.getProgramParameter(item.program, gl.LINK_STATUS)) return false;
        const total = gl.getProgramParameter(item.program, gl.ACTIVE_UNIFORMS);
        for (let i = 0; i < total; i++) {
          const info = gl.getActiveUniform(item.program, i);
          if (info) item.uniforms[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(item.program, info.name);
        }
        return true;
      };
      const toRgb = hex => {
        let h = String(hex || "#ffffff").replace("#", "").trim();
        if (h.length === 3 || h.length === 4) h = h.slice(0, 3).split("").map(c => c + c).join("");
        const num = parseInt(h.slice(0, 6), 16);
        if (Number.isNaN(num)) return [1, 1, 1];
        return [((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255];
      };
      const orient = (yaw, pitch) => {
        const cp = Math.cos(pitch);
        const f = [Math.sin(yaw) * cp, -Math.sin(pitch), Math.cos(yaw) * cp];
        const r = [Math.cos(yaw), 0, -Math.sin(yaw)];
        const u = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
        return { f, r, u };
      };
      const lens = aspect => clamp(0.4877 / aspect, FOV, 0.6);
      const viewProjection = ({ eye, f, r, u }, aspect, out) => {
        const t = 1 / lens(aspect);
        const nf = 1 / (NEAR - FAR);
        const view = [
          r[0], u[0], -f[0], 0,
          r[1], u[1], -f[1], 0,
          r[2], u[2], -f[2], 0,
          -(r[0] * eye[0] + r[1] * eye[1] + r[2] * eye[2]),
          -(u[0] * eye[0] + u[1] * eye[1] + u[2] * eye[2]),
          f[0] * eye[0] + f[1] * eye[1] + f[2] * eye[2],
          1
        ];
        const projection = [t / aspect, 0, 0, 0, 0, t, 0, 0, 0, 0, (FAR + NEAR) * nf, -1, 0, 0, 2 * FAR * NEAR * nf, 0];
        for (let c = 0; c < 4; c++) {
          for (let row = 0; row < 4; row++) {
            let sum = 0;
            for (let k = 0; k < 4; k++) sum += projection[k * 4 + row] * view[c * 4 + k];
            out[c * 4 + row] = sum;
          }
        }
        return out;
      };

      const ratio = Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.0 : 1.25);
      const gl = canvas.getContext("webgl2", {
        alpha: true,
        premultipliedAlpha: true,
        antialias: ratio < 1.5,
        depth: true,
        stencil: false,
        powerPreference: "high-performance"
      });
      if (!gl) return;

      const parallel = gl.getExtension("KHR_parallel_shader_compile");
      const floatTargets = !!gl.getExtension("EXT_color_buffer_float");
      const terrain = link(gl, terrainVertex(floatTargets), terrainFragment(floatTargets));
      let fieldProgram = floatTargets ? link(gl, FULLSCREEN, FIELD) : null;
      let sculptProgram = floatTargets ? link(gl, FULLSCREEN, SCULPT) : null;
      const downProgram = link(gl, FULLSCREEN, DOWNSAMPLE);
      const blurProgram = link(gl, FULLSCREEN, BLUR);
      const compositeProgram = link(gl, FULLSCREEN, COMPOSITE);
      const markerProgram = link(gl, MARKER_VERTEX, MARKER_FRAGMENT);
      if (!terrain || !downProgram || !blurProgram || !compositeProgram || !markerProgram) return;

      const currentProgs = () =>
        [terrain, fieldProgram, sculptProgram, downProgram, blurProgram, compositeProgram, markerProgram].filter(Boolean);
      const linked = () =>
        !parallel || currentProgs().every(item => gl.getProgramParameter(item.program, parallel.COMPLETION_STATUS_KHR));
      const optional = item => {
        if (!item || resolve(gl, item)) return item;
        gl.deleteProgram(item.program);
        return null;
      };
      const settle = () => {
        fieldProgram = optional(fieldProgram);
        sculptProgram = optional(sculptProgram);
        return [terrain, downProgram, blurProgram, compositeProgram, markerProgram].every(item => resolve(gl, item));
      };
      if (!parallel && !settle()) return;

      const vao = gl.createVertexArray();
      const format = floatTargets ? gl.RGBA16F : gl.RGBA8;

      const createTexture = (width, height, internal, wrap) => {
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texStorage2D(gl.TEXTURE_2D, 1, internal, width, height);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
        return texture;
      };
      const createTarget = () => ({ texture: null, framebuffer: gl.createFramebuffer(), depth: null, width: 0, height: 0 });
      const allocate = (target, width, height, withDepth) => {
        if (target.texture && target.width === width && target.height === height) return;
        if (target.texture) gl.deleteTexture(target.texture);
        target.texture = createTexture(width, height, format, gl.CLAMP_TO_EDGE);
        target.width = width; target.height = height;
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target.texture, 0);
        if (withDepth) {
          if (!target.depth) target.depth = gl.createRenderbuffer();
          gl.bindRenderbuffer(gl.RENDERBUFFER, target.depth);
          gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, target.depth);
        }
      };

      const source = createTarget();
      const levels = Array.from({ length: BLOOM_LEVELS }, () => [createTarget(), createTarget()]);
      let sculpt = sculptProgram ? [0, 1].map(() => {
        const texture = createTexture(SCULPT_SIZE, SCULPT_SIZE, gl.RG16F, gl.REPEAT);
        const framebuffer = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return { texture, framebuffer };
      }) : null;
      const blank = createTexture(1, 1, gl.RGBA8, gl.REPEAT);
      const field = { texture: null, heights: null, framebuffer: gl.createFramebuffer(), width: 0, height: 0 };
      let sculptIndex = 0;

      const reserveField = (width, height) => {
        if (field.texture && width <= field.width && height <= field.height) return;
        if (field.texture) gl.deleteTexture(field.texture);
        if (field.heights) gl.deleteTexture(field.heights);
        field.width = Math.max(width, Math.ceil(field.width * 1.25), 64);
        field.height = Math.max(height, Math.ceil(field.height * 1.25), 64);
        field.texture = createTexture(field.width, field.height, gl.RGBA16F, gl.CLAMP_TO_EDGE);
        field.heights = createTexture(field.width, field.height, gl.R32F, gl.CLAMP_TO_EDGE);
        gl.bindTexture(gl.TEXTURE_2D, field.heights);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER, field.framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, field.texture, 0);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, field.heights, 0);
        gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      };

      const bind = (unit, texture) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
      };

      const reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      const matrix = new Float32Array(16);
      const pulseData = new Float32Array(MAX_PULSES * 4);
      const glitchData = new Float32Array(12);
      const glitch = { until: 0, next: 1.5, roll: 0, seed: 0 };
      const pulses = [];
      const pointer = { x: 0, y: 0, inside: false };
      const view = { width: 1, height: 1, ratio: 1, cell: 0.05, cellKey: "" };
      const state = {
        intro: settings.intro && !reduce ? 0 : 1,
        rise: 1,
        travelX: 0,
        travelZ: 0,
        morph: 0,
        yaw: 0,
        pitch: 0,
        yawVelocity: 0,
        pitchVelocity: 0,
        presence: 0,
        focus: ORBIT,
        hit: null,
        brushFrom: null,
        sculptLife: 0,
        burst: null,
        level: 0,
        trace: 0,
        clock: 0,
        tilt: settings.tilt,
        elevation: settings.elevation,
        scale: settings.scale
      };
      state.rise = smoother(state.intro);
      let raf = 0, last = 0, ready = !parallel;

      const camera = () => {
        const pitch = Math.min((state.tilt * Math.PI) / 180 + state.pitch, Math.PI / 2 - 1e-4);
        const frame = orient(state.yaw, pitch);
        const lift = state.elevation * HEIGHT * state.rise * 0.18;
        const clearance = state.elevation * HEIGHT * state.rise * 1.3 + 0.9;
        const distance = Math.max(ORBIT, (clearance - lift) / Math.sin(pitch));
        return {
          f: frame.f, r: frame.r, u: frame.u,
          distance,
          eye: [-frame.f[0] * distance, lift - frame.f[1] * distance, -frame.f[2] * distance]
        };
      };
      const rayDirection = (cam, nx, ny) => {
        const aspect = view.width / view.height;
        const t = lens(aspect);
        const d = [0, 1, 2].map(i => cam.f[i] + cam.r[i] * nx * t * aspect + cam.u[i] * ny * t);
        const len = Math.hypot(d[0], d[1], d[2]);
        return d.map(v => v / len);
      };
      const along = (cam, d) => d[0] * cam.f[0] + d[1] * cam.f[1] + d[2] * cam.f[2];
      const groundDepth = (cam, ny) => {
        const d = rayDirection(cam, 0, ny);
        if (d[1] > -1e-3) return Infinity;
        return (cam.eye[1] / -d[1]) * along(cam, d);
      };
      const nearRange = (cam, s) => [groundDepth(cam, -1) * 0.9, cam.distance, s.foreground];
      const settleAt = (cam, near, x, z) => {
        const depth = (x - cam.eye[0]) * cam.f[0] - cam.eye[1] * cam.f[1] + (z - cam.eye[2]) * cam.f[2];
        return near[2] + (1 - near[2]) * smoother((depth - near[0]) / Math.max(near[1] - near[0], 1e-3));
      };
      const pick = (cam, s, nx, ny) => {
        const d = rayDirection(cam, nx, ny);
        const height = state.elevation * HEIGHT * state.rise;
        const frequency = FREQUENCY / state.scale;
        const near = nearRange(cam, s);
        const above = distance => {
          const x = cam.eye[0] + d[0] * distance;
          const z = cam.eye[2] + d[2] * distance;
          const ground = relief(state.travelX + x, state.travelZ + z, frequency, state.morph * 0.37, state.morph * 0.23);
          return cam.eye[1] + d[1] * distance - ground * height * settleAt(cam, near, x, z);
        };
        let distance = NEAR;
        let gap = above(distance);
        for (let i = 0; i < 200 && distance < FAR * 0.5; i++) {
          const next = distance + Math.max(0.02, gap * 0.4);
          const value = above(next);
          if (value < 0) {
            let lo = distance, hi = next;
            for (let k = 0; k < 10; k++) {
              const mid = (lo + hi) * 0.5;
              if (above(mid) < 0) hi = mid; else lo = mid;
            }
            return {
              x: state.travelX + cam.eye[0] + d[0] * hi,
              y: cam.eye[1] + d[1] * hi,
              z: state.travelZ + cam.eye[2] + d[2] * hi,
              depth: hi * along(cam, d)
            };
          }
          distance = next; gap = value;
        }
        return null;
      };
      const footprint = (cam, s, fadeEnd) => {
        const ceiling = state.elevation * HEIGHT * state.rise * 1.7 + 0.2 + s.mouseStrength;
        const box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity, near: Infinity };
        const add = (d, distance) => {
          const x = cam.eye[0] + d[0] * distance;
          const z = cam.eye[2] + d[2] * distance;
          box.minX = Math.min(box.minX, x); box.maxX = Math.max(box.maxX, x);
          box.minZ = Math.min(box.minZ, z); box.maxZ = Math.max(box.maxZ, z);
        };
        for (const nx of [-1.08, 0, 1.08]) {
          for (const ny of [-1.08, 1.08]) {
            const d = rayDirection(cam, nx, ny);
            const forward = Math.max(along(cam, d), 1e-3);
            let near = NEAR;
            let far = (fadeEnd * 1.05) / forward;
            if (d[1] < -1e-4) {
              near = Math.max(NEAR, (cam.eye[1] - ceiling) / -d[1]);
              far = Math.min(far, cam.eye[1] / -d[1]);
            }
            near = Math.min(near, far);
            add(d, near); add(d, far);
            box.near = Math.min(box.near, near * forward);
          }
        }
        return box;
      };
      const grid = (box, cell) => {
        const camX = Math.floor(state.travelX / cell);
        const camZ = Math.floor(state.travelZ / cell);
        const fracX = state.travelX - camX * cell;
        const fracZ = state.travelZ - camZ * cell;
        const k0 = Math.floor((box.minX + fracX) / cell) - 2;
        const m0 = Math.floor((box.minZ + fracZ) / cell) - 2;
        const columns = clamp(Math.ceil((box.maxX + fracX) / cell) + 2 - k0, 1, 4000);
        const rows = clamp(Math.ceil((box.maxZ + fracZ) / cell) + 2 - m0, 1, Math.floor((MAX_CELLS * 1.5) / columns));
        return { cell, camX, camZ, fracX, fracZ, k0, m0, columns, rows };
      };

      const render = () => {
        if (!ready) return;
        const s = settings;
        const cam = camera();
        viewProjection(cam, view.width / view.height, matrix);

        const bottom = groundDepth(cam, -1);
        const top = Math.min(groundDepth(cam, 1), cam.distance * 3.2);
        const horizon = Math.max(top, bottom * 1.6, cam.distance * 1.4);
        const fadeEnd = horizon + (bottom * 1.8 - horizon) * s.fog;
        const fadeStart = fadeEnd * 0.7 + (bottom * 0.7 - fadeEnd * 0.7) * s.fog;
        const box = footprint(cam, s, fadeEnd);

        const cellKey = `${view.width}x${view.height}@${view.ratio}|${Math.round(state.tilt / 4)}|${Math.round(state.elevation * 5)}|${s.fog}`;
        if (cellKey !== view.cellKey) {
          view.cellKey = cellKey;
          const focal = (view.height * view.ratio * 0.5) / lens(view.width / view.height);
          let cell = clamp((14 * Math.max(box.near, 0.5)) / focal, 0.02, 0.4);
          const cells = ((box.maxX - box.minX) * (box.maxZ - box.minZ)) / (cell * cell);
          if (cells > MAX_CELLS) cell *= Math.sqrt(cells / MAX_CELLS);
          view.cell = cell;
        }

        const color = toRgb(s.color);
        const height = state.elevation * HEIGHT * state.rise;
        const layout = grid(box, view.cell);
        const near = nearRange(cam, s);
        const touch = state.hit && s.mouseInteraction ? state.presence : 0;
        const heatStrength = touch * (0.35 + 0.5 * s.mouseStrength);
        const focusScale = s.depthOfField * view.height * 0.016;
        const reveal = smoother(state.intro / 0.35);
        const hitX = state.hit ? state.hit.x : 0;
        const hitZ = state.hit ? state.hit.z : 0;

        pulseData.fill(0);
        pulses.forEach((p, i) => {
          pulseData.set([p.x, p.z, p.age * 4.2, Math.exp(-p.age * 1.1) * smoother(p.age / 0.08)], i * 4);
        });

        gl.bindVertexArray(vao);
        if (fieldProgram) {
          const width = layout.columns + 7;
          const height2 = layout.rows + 7;
          reserveField(width, height2);
          gl.bindFramebuffer(gl.FRAMEBUFFER, field.framebuffer);
          gl.viewport(0, 0, width, height2);
          gl.useProgram(fieldProgram.program);
          const f = fieldProgram.uniforms;
          bind(0, sculpt ? sculpt[sculptIndex].texture : blank);
          gl.uniform1i(f.uSculpt, 0);
          gl.uniform1f(f.uSculptOn, sculpt ? 1 : 0);
          gl.uniform1f(f.uFrequency, FREQUENCY / state.scale);
          gl.uniform2f(f.uMorph, state.morph * 0.37, state.morph * 0.23);
          gl.uniform4fv(f.uPulses, pulseData);
          gl.uniform2i(f.uBase, layout.k0 - 2 + layout.camX, layout.m0 - 2 + layout.camZ);
          gl.uniform1f(f.uCell, layout.cell);
          gl.uniform1f(f.uDetail, s.detail);
          gl.disable(gl.DEPTH_TEST);
          gl.disable(gl.BLEND);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
        }

        const drawTerrain = (pixel, width, targetHeight, stride) => {
          gl.viewport(0, 0, width, targetHeight);
          gl.useProgram(terrain.program);
          const u = terrain.uniforms;
          bind(0, fieldProgram ? field.texture : blank);
          gl.uniform1i(u.uField, 0);
          bind(1, fieldProgram ? field.heights : blank);
          gl.uniform1i(u.uHeightField, 1);
          gl.uniform1f(u.uFrequency, FREQUENCY / state.scale);
          gl.uniform2f(u.uMorph, state.morph * 0.37, state.morph * 0.23);
          gl.uniform4fv(u.uPulses, pulseData);
          gl.uniform2i(u.uOrigin, layout.k0, layout.m0);
          gl.uniform2i(u.uCamCell, layout.camX, layout.camZ);
          gl.uniform2f(u.uCamFrac, layout.fracX, layout.fracZ);
          gl.uniform1f(u.uCell, layout.cell);
          gl.uniform1i(u.uStride, stride);
          gl.uniform1f(u.uHeight, height);
          gl.uniform3fv(u.uEye, cam.eye);
          gl.uniform3fv(u.uForward, cam.f);
          gl.uniform3fv(u.uNear, near);
          gl.uniform1f(u.uRefDepth, cam.distance);
          gl.uniformMatrix4fv(u.uViewProj, false, matrix);
          gl.uniform1f(u.uDetail, s.detail);
          gl.uniform1f(u.uLines, s.lineCount);
          gl.uniform1f(u.uLineWidth, s.lineWidth * pixel);
          gl.uniform1f(u.uMajor, s.majorLines ? 1 : 0);
          gl.uniform3fv(u.uColor, color);
          gl.uniform1f(u.uBrightness, s.brightness);
          gl.uniform2f(u.uFade, fadeStart, fadeEnd);
          gl.uniform3f(u.uFocus, state.focus, focusScale * pixel, view.height * 0.03 * pixel);
          gl.uniform4f(u.uHeat, hitX, hitZ, 0.9 * s.mouseRadius, heatStrength);
          gl.uniform4f(u.uLamp, hitX, state.hit ? state.hit.y + 1.4 : 0, hitZ, heatStrength);
          gl.uniform4f(u.uTrace, state.level, state.trace, hitX, hitZ);
          gl.uniform3fv(u.uSun, SUN);
          gl.uniform1f(u.uReveal, reveal);
          gl.uniform1f(u.uLightMode, s.lightMode ? 1 : 0);
          gl.uniform1f(u.uOpacity, s.opacity);
          gl.uniform4fv(u.uGlitch, glitchData);
          gl.uniform1f(u.uGlitchSeed, glitch.seed);
          gl.uniform1f(u.uPixel, pixel);
          gl.enable(gl.DEPTH_TEST);
          gl.depthFunc(gl.LESS);
          gl.disable(gl.BLEND);
          gl.clearColor(0, 0, 0, 0);
          gl.clearDepth(1);
          gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
          gl.drawArraysInstanced(
            gl.TRIANGLE_STRIP,
            0,
            2 * (Math.ceil(layout.columns / stride) + 1),
            Math.ceil(layout.rows / stride)
          );
          gl.disable(gl.DEPTH_TEST);
        };

        const bloom = s.glow > 0.001;
        if (bloom) {
          const width = Math.max(1, Math.round(view.width / 2));
          const targetHeight = Math.max(1, Math.round(view.height / 2));
          allocate(source, width, targetHeight, true);
          levels.forEach((pair, index) => {
            const w2 = Math.max(1, Math.round(view.width / Math.pow(2, index + 2)));
            const h2 = Math.max(1, Math.round(view.height / Math.pow(2, index + 2)));
            allocate(pair[0], w2, h2, false);
            allocate(pair[1], w2, h2, false);
          });
          gl.bindFramebuffer(gl.FRAMEBUFFER, source.framebuffer);
          drawTerrain(0.5, width, targetHeight, 2);
          let from = source;
          levels.forEach(([front, back]) => {
            gl.bindFramebuffer(gl.FRAMEBUFFER, front.framebuffer);
            gl.viewport(0, 0, front.width, front.height);
            gl.useProgram(downProgram.program);
            bind(0, from.texture);
            gl.uniform1i(downProgram.uniforms.uSource, 0);
            gl.uniform2f(downProgram.uniforms.uTarget, front.width, front.height);
            gl.uniform2f(downProgram.uniforms.uTexel, 1 / from.width, 1 / from.height);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.useProgram(blurProgram.program);
            gl.uniform1i(blurProgram.uniforms.uSource, 0);
            gl.uniform2f(blurProgram.uniforms.uTarget, back.width, back.height);
            gl.bindFramebuffer(gl.FRAMEBUFFER, back.framebuffer);
            bind(0, front.texture);
            gl.uniform2f(blurProgram.uniforms.uStep, 1 / front.width, 0);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            gl.bindFramebuffer(gl.FRAMEBUFFER, front.framebuffer);
            bind(0, back.texture);
            gl.uniform2f(blurProgram.uniforms.uStep, 0, 1 / back.height);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
            from = front;
          });
        }

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        drawTerrain(view.ratio, canvas.width, canvas.height, 1);

        if (bloom) {
          gl.viewport(0, 0, canvas.width, canvas.height);
          gl.useProgram(compositeProgram.program);
          const c = compositeProgram.uniforms;
          levels.forEach(([front], index) => {
            bind(index, front.texture);
            gl.uniform1i(c[`uBloom${index}`], index);
          });
          gl.uniform2f(c.uView, canvas.width, canvas.height);
          gl.uniform1f(c.uGlow, s.glow * reveal);
          gl.uniform1f(c.uLightMode, s.lightMode ? 1 : 0);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          gl.disable(gl.BLEND);
        }
        for (let unit = BLOOM_LEVELS; unit >= 0; unit--) bind(unit, null);
      };

      const updateSculpt = (s, dt) => {
        if (!sculpt || !sculptProgram) return false;
        const brush = s.mouseInteraction && s.hoverEffect === "lift" && state.presence > 0.001 ? state.hit : null;
        const burst = state.burst;
        if (!brush && !burst && state.sculptLife <= 0) return false;
        const from = state.brushFrom || brush;
        const read = sculpt[sculptIndex];
        const write = sculpt[1 - sculptIndex];
        gl.bindFramebuffer(gl.FRAMEBUFFER, write.framebuffer);
        gl.viewport(0, 0, SCULPT_SIZE, SCULPT_SIZE);
        gl.useProgram(sculptProgram.program);
        const u = sculptProgram.uniforms;
        bind(0, read.texture);
        gl.uniform1i(u.uPrevious, 0);
        if (brush && from) gl.uniform4f(u.uSegment, from.x, from.z, brush.x, brush.z);
        else gl.uniform4f(u.uSegment, 0, 0, 0, 0);
        gl.uniform4f(u.uBrush, 1.1 * s.mouseRadius, 0.9 * s.mouseStrength, 1 - Math.exp(-dt * 7), brush ? state.presence : 0);
        gl.uniform4f(u.uBurst, 0, 0, 1, 0);
        const tau = 0.25 + 3 * s.trail * s.trail;
        gl.uniform2f(u.uDecay, Math.exp(-dt / tau), Math.exp(-dt / 0.7));
        gl.disable(gl.BLEND);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        sculptIndex = 1 - sculptIndex;
        state.brushFrom = brush ? { x: brush.x, z: brush.z } : null;
        if (brush || burst) state.sculptLife = tau * 6;
        else state.sculptLife -= dt;
        return true;
      };

      const resize = () => {
        view.width = Math.max(1, window.innerWidth);
        view.height = Math.max(1, window.innerHeight);
        view.ratio = Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.0 : 1.25);
        const pw = Math.max(1, Math.round(view.width * view.ratio));
        const ph = Math.max(1, Math.round(view.height * view.ratio));
        if (canvas.width !== pw || canvas.height !== ph) {
          canvas.width = pw;
          canvas.height = ph;
        }
        if (currentTheme === "topography") wake(false);
      };

      const frame = now => {
        raf = 0;
        if (document.hidden || currentTheme !== "topography" || document.body.classList.contains("fx-off")) return;
        if (window.__bgPauseUntil && now < window.__bgPauseUntil) { last = now; raf = requestAnimationFrame(frame); return; }
        if (!ready) {
          if (gl.isContextLost()) return;
          if (!linked()) { raf = requestAnimationFrame(frame); return; }
          if (!settle()) return;
          if (!sculptProgram && sculpt) {
            sculpt.forEach(t => { gl.deleteTexture(t.texture); gl.deleteFramebuffer(t.framebuffer); });
            sculpt = null;
          }
          ready = true;
          render();
        }
        const s = settings;
        const dt = last ? clamp((now - last) / 1000, 0, 1 / 20) : 1 / 60;
        last = now;

        if (!s.intro || reduce) state.intro = 1;
        else if (state.intro < 1) state.intro = Math.min(1, state.intro + dt / INTRO_SECONDS);
        state.rise = smoother(state.intro);
        state.clock += dt;

        if (!reduce) {
          state.travelX += s.direction[0] * s.speed * 0.8 * dt;
          state.travelZ += s.direction[1] * s.speed * 0.8 * dt;
          state.morph += s.morph * 0.12 * dt;
        }

        const engaged = pointer.inside && s.mouseInteraction;
        state.presence += ((engaged ? 1 : 0) - state.presence) * (1 - Math.exp(-dt / (engaged ? 0.18 : 0.45)));

        const nx = (pointer.x / view.width) * 2 - 1;
        const ny = 1 - (pointer.y / view.height) * 2;
        const lean = reduce || !engaged ? 0 : s.parallax;
        const targetYaw = nx * lean * 0.09;
        const targetPitch = -ny * lean * 0.045;
        state.yawVelocity += (38 * (targetYaw - state.yaw) - 11 * state.yawVelocity) * dt;
        state.pitchVelocity += (38 * (targetPitch - state.pitch) - 11 * state.pitchVelocity) * dt;
        state.yaw += state.yawVelocity * dt;
        state.pitch += state.pitchVelocity * dt;

        const cam = camera();
        if (engaged) {
          state.hit = pick(cam, s, nx, ny);
          if (state.hit && state.brushFrom) {
            const jump = Math.hypot(state.hit.x - state.brushFrom.x, state.hit.z - state.brushFrom.z);
            if (jump > 3 * s.mouseRadius) state.brushFrom = null;
          }
        } else if (state.presence < 0.002) {
          state.hit = null;
          state.brushFrom = null;
        }

        const focusTarget = state.hit && s.depthOfField > 0 ? state.hit.depth : cam.distance;
        state.focus += (focusTarget - state.focus) * (1 - Math.exp(-dt / 0.35));

        for (let i = pulses.length - 1; i >= 0; i--) {
          pulses[i].age += dt;
          if (pulses[i].age > 4) pulses.splice(i, 1);
        }

        updateSculpt(s, dt);
        render();
        raf = requestAnimationFrame(frame);
      };

      function wake(replayIntro) {
        if (replayIntro && !reduce) state.intro = 0;
        if (!raf && !document.hidden && currentTheme === "topography" && !document.body.classList.contains("fx-off")) {
          last = 0;
          raf = requestAnimationFrame(frame);
        }
      }

      window.prewarmTopographyTheme = function() {
        if (gl.isContextLost()) return;
        state.intro = 1;
        state.rise = 1;
        resize();
        if (!ready) {
          if (!linked()) return;
          if (!settle()) return;
          if (!sculptProgram && sculpt) {
            sculpt.forEach(t => { gl.deleteTexture(t.texture); gl.deleteFramebuffer(t.framebuffer); });
            sculpt = null;
          }
          ready = true;
        }
        render();
      };
      window.wakeTopographyTheme = function(replayIntro) {
        state.intro = 1;
        state.rise = 1;
        resize();
        wake(false);
      };

      window.addEventListener("pointermove", e => {
        if (currentTheme !== "topography") return;
        pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true;
        wake(false);
      }, { passive: true });
      window.addEventListener("pointerdown", e => {
        if (currentTheme !== "topography") return;
        pointer.x = e.clientX; pointer.y = e.clientY; pointer.inside = true;
        wake(false);
        const hit = pick(camera(), settings, (e.clientX / view.width) * 2 - 1, 1 - (e.clientY / view.height) * 2);
        if (hit) {
          if (pulses.length >= MAX_PULSES) pulses.shift();
          pulses.push({ x: hit.x, z: hit.z, age: 0 });
        }
      }, { passive: true });
      window.addEventListener("pointerup", e => {
        if (e.pointerType === "touch") pointer.inside = false;
      }, { passive: true });
      document.documentElement.addEventListener("pointerleave", () => { pointer.inside = false; });
      document.addEventListener("visibilitychange", () => wake(false));
      window.addEventListener("resize", resize, { passive: true });

      resize();
      if (currentTheme === "topography") wake(true);
    })();
    /* =========================================================================
       EXACT WEBGL2 GHOSTFIBERS ENGINE (PORTED 1:1 FROM USER GHOSTFIBERS.JSX)
       Props: glowColor="#eab308", lineColor="#dff4ff", secondaryColor="#ffc100",
       layers=2, twist=0.5, threads=96, fiberStyle="lines", depthOfField=1.1,
       hoverEffect="focus", intro=true, mouseInteraction=true, gradient="along",
       waves=0.8, volume=0.5, scale=1.15, tips=1, foldGlow=0.3, flow=0.25, sparkle=0.3
       ========================================================================= */
    (function mountGhostFibersTheme() {
      const container = document.getElementById("fibersStage");
      const canvas = document.getElementById("fibersCanvas");
      if (!container || !canvas) return;

      const MAX_RENDER_DIM = 2400;
      const BLOOM_LEVELS = 5;
      const INTRO_SECONDS = 2.6;
      const CAMERA = 7.5;
      const FOV = 0.56;
      const RIBBON_LENGTH = 24;
      const HOVER_EFFECTS = { focus: 0, part: 1, none: 2 };
      const FIBER_STYLES = { dots: 0, dashes: 0.45, lines: 1 };
      const GRADIENTS = { depth: 0, along: 1, across: 2 };
      const RIBBON_TINT = [0, 0.75, 0.35];
      const PLACEMENTS = [
        [0, 0, 0, 0],
        [1.9, -4.6, -0.08, 2.4],
        [-1.05, 2.0, 0.12, 4.1]
      ];
      const RIBBON_GAIN = [1, 0.5, 0.55];
      const DEG = Math.PI / 180;
      const FOCAL = 1 / (2 * Math.tan(FOV / 2));

      const settings = {
        glowColor: "#eab308",
        lineColor: "#dff4ff",
        secondaryColor: "#ffc100",
        gradient: GRADIENTS.along,
        speed: 0.5,
        scale: 1.15,
        rotation: 18 * DEG,
        rollSpeed: 0.15,
        layers: 2,
        waves: 0.8,
        twist: 0.5,
        threads: 96,
        volume: 0.5,
        spread: 1,
        density: 1,
        thickness: 1,
        flow: 0.25,
        dotLength: FIBER_STYLES.lines,
        tips: 1,
        foldGlow: 0.3,
        perspective: 0.65,
        depthOfField: 1.1,
        focusDepth: 0,
        particles: 0.5,
        sparkle: 0.3,
        glow: 0.8,
        brightness: 1,
        vignette: 0.3,
        grain: 0.06,
        mouseInteraction: true,
        hover: HOVER_EFFECTS.focus,
        mouseStrength: 1,
        pulseOnClick: true,
        intro: true,
        lightMode: false,
        paused: false
      };

      const HEADER = `#version 300 es
precision highp float;
`;

      const SHAPE = `
uniform float uTime;
uniform float uTwist;
uniform float uRoll;
uniform float uWaves;
uniform float uWidth;
uniform float uRibbon;
uniform mat3 uOrient;
uniform float uScale;
uniform vec4 uPlace;
uniform float uVolume;

float hash11(float n) {
  return fract(sin(n * 91.3458) * 47453.5453);
}

vec3 centerLocal(float s) {
  float t = uTime;
  float ph = uPlace.w;
  float x = s * ${RIBBON_LENGTH.toFixed(1)};
  float y = uWaves * (0.52 * sin(x * 0.43 + t * 0.31 + ph) + 0.26 * sin(x * 0.79 - t * 0.23 + 1.3 + ph * 0.7)) + uPlace.x + x * uPlace.z;
  float z = uWaves * 0.65 * sin(x * 0.33 + t * 0.19 + 0.7 + ph * 1.3) + uPlace.y;
  return vec3(x, y, z);
}

float twistAt(float s, float layer) {
  float x = s * ${RIBBON_LENGTH.toFixed(1)};
  return uTwist * 0.483 * x + uRoll + uPlace.w * 0.6 + layer * uVolume * 0.42 + 0.5 * sin(x * 0.26 + uTime * 0.27 + uPlace.w);
}

vec3 ribbonPoint(float s, float v, float n, float layer, out vec3 normal) {
  vec3 c0 = centerLocal(s);
  vec3 c1 = centerLocal(s + 0.004);
  vec3 tangent = normalize(c1 - c0);
  vec3 up = vec3(0.0, 1.0, 0.0);
  vec3 n0 = normalize(up - tangent * dot(up, tangent));
  vec3 b0 = cross(tangent, n0);
  float th = twistAt(s, layer);
  vec3 across = cos(th) * n0 + sin(th) * b0;
  vec3 sheet = -sin(th) * n0 + cos(th) * b0;
  float halfWidth = uWidth * (0.78 + 0.22 * cos(s * 3.14159));
  vec3 local = c0 + across * v * halfWidth + sheet * (n + layer * uVolume * 0.16) * halfWidth;
  normal = uOrient * sheet;
  return uOrient * (local * uScale);
}
`;

      const DOT_VERTEX = `${HEADER}
${SHAPE}
uniform mat4 uViewProj;
uniform vec3 uEye;
uniform vec2 uViewport;
uniform float uDpr;
uniform float uFibers;
uniform float uDots;
uniform float uFlow;
uniform float uSize;
uniform float uFocus;
uniform float uDof;
uniform float uMaxCoc;
uniform float uFocal;
uniform float uIntro;
uniform vec4 uPulse;
uniform vec4 uHover;
uniform float uPart;
uniform float uDotLength;
uniform float uSparkle;
uniform float uDepthSpread;
uniform float uGain;
uniform float uTips;
uniform float uTint;
uniform float uGradient;
uniform float uFold;

out vec2 vLocal;
out float vRadius;
out float vSegment;
out vec3 vLight;
out float vTint;

vec3 project(vec3 world, out float depth) {
  vec4 clip = uViewProj * vec4(world, 1.0);
  depth = clip.w;
  vec2 ndc = clip.xy / clip.w;
  return vec3((ndc * 0.5 + 0.5) * uViewport, clip.w);
}

vec2 part(vec2 px) {
  if (uPart <= 0.0 || uHover.w <= 0.0) return px;
  vec2 away = px - uHover.xy;
  float dist = length(away);
  float radius = uHover.z;
  float push = uPart * uHover.w * radius * 0.55 * exp(-dist * dist / (radius * radius));
  return px + away / max(dist, 1e-3) * push * smoothstep(0.0, radius * 0.25, dist);
}

void main() {
  int perFiber = int(uDots);
  int fiber = gl_InstanceID / perFiber;
  int bead = gl_InstanceID - fiber * perFiber;
  float fi = float(fiber);
  float fk = float(bead);

  float seed = hash11(fi * 1.731 + uRibbon * 17.0);
  float s = fract((fk + uFlow + seed * uDots) / uDots) - 0.5;
  float sNext = s + 1.0 / uDots;
  float layer = mod(fi, 3.0) - 1.0;
  float slot = floor(fi / 3.0);
  float perLayer = max(floor(uFibers / 3.0), 1.0);
  float v = ((slot + 0.5) / perLayer) * 2.0 - 1.0 + (hash11(fi * 3.113 + 4.0) - 0.5) * (1.6 / perLayer) + layer * 0.12 / perLayer;
  float depthOffset = (hash11(fi * 7.919 + 2.0) - 0.5) * uDepthSpread * (0.35 + 6.0 * s * s);

  vec3 normal;
  vec3 world = ribbonPoint(s, v, depthOffset, layer, normal);
  vec3 nextNormal;
  vec3 nextWorld = ribbonPoint(sNext, v, depthOffset, layer, nextNormal);

  float depth;
  vec3 p0 = project(world, depth);
  float nextDepth;
  vec3 p1 = project(nextWorld, nextDepth);
  vec2 px = part(p0.xy);
  vec2 pxNext = part(p1.xy);

  float baseRadius = max(0.5 * uSize * uDpr * uFocal / max(depth, 0.1), 0.45);
  float coc = min(uDof * abs(1.0 - uFocus / max(depth, 0.1)) * uViewport.y * 0.035, uMaxCoc * uDpr);
  float radius = baseRadius + coc;
  float spill = max(10.0 * uDpr, baseRadius);
  float energy = pow(baseRadius / min(radius, spill), 1.25) * pow(min(1.0, spill / radius), 2.0);

  vec3 toEye = normalize(uEye - world);
  float facing = abs(dot(normalize(normal), toEye));
  float focalPx = uViewport.y * ${FOCAL.toFixed(5)} / max(depth, 0.1);
  float widthPx = 2.0 * uWidth * uScale * focalPx;
  float stack = (widthPx * facing + 2.0 * baseRadius) / (widthPx + 2.0 * baseRadius);
  float spacingFace = length(nextWorld - world) * focalPx;
  float trail = (length(p1.xy - p0.xy) + 2.0 * baseRadius) / (spacingFace + 2.0 * baseRadius);
  float crowd = sqrt(clamp(stack * trail, 0.002, 1.0));
  float fold = pow(1.0 - facing, 6.0) * uFold;
  float endFade = smoothstep(0.5, 0.4, abs(s)) * smoothstep(1.6, 4.2, depth);
  float tipEnd = mix(0.6, 0.06 + 0.26 * hash11(fi * 9.137 + uPlace.w * 3.0), uTips);
  float tip = exp(-pow((s - tipEnd) / 0.0065, 2.0)) * uTips;
  endFade *= smoothstep(tipEnd + 0.003, tipEnd - 0.001, s);
  float appear = smoothstep(0.0, 0.12, uIntro * 1.3 - (s + 0.5) - seed * 0.12);
  float twinklePhase = hash11(fi * 13.7 + fk * 0.917 + uRibbon * 3.0);
  float twinkle = pow(max(sin(uTime * (1.2 + 2.6 * twinklePhase) * 3.0 + twinklePhase * 61.0), 0.0), 36.0) * uSparkle * (1.0 - 0.85 * uDotLength);
  float pulseGap = abs(s - uPulse.x) - uPulse.y * 0.42;
  float pulse = uPulse.z * exp(-pulseGap * pulseGap / 0.0018) * (abs(uPulse.w - uRibbon) < 0.5 ? 1.0 : 0.35);
  float strength = mix(0.45, 1.0, hash11(fi * 5.37 + 1.0)) * mix(1.0, 0.72, abs(layer) * uVolume);
  float intensity = energy * crowd * strength * endFade * appear * 0.8 * uGain * (1.0 + fold * 7.0 + twinkle * 5.0 + pulse * 4.0 + tip * 7.0);
  float highlight = clamp(fold * 0.55 + twinkle + pulse + tip, 0.0, 1.0);

  vec2 segment = (pxNext - px) * uDotLength;
  float segmentLength = length(segment);
  intensity *= mix(1.0, (2.0 * radius) / (segmentLength + 2.0 * radius) * 1.6, uDotLength);
  vec2 axis = segmentLength > 1e-3 ? segment / segmentLength : vec2(1.0, 0.0);
  vec2 perp = vec2(-axis.y, axis.x);
  vec2 corner = vec2(gl_VertexID == 1 || gl_VertexID == 3 ? 1.0 : 0.0, gl_VertexID >= 2 ? 1.0 : 0.0);
  float along = mix(-radius, segmentLength + radius, corner.x);
  float across = mix(-radius, radius, corner.y);
  vec2 position = px + axis * along + perp * across;

  vLocal = vec2(along, across);
  vRadius = radius;
  vSegment = segmentLength;
  vLight = vec3(intensity, highlight, coc / max(radius, 1e-3));
  float depthTint = clamp(uTint + smoothstep(uFocus, uFocus + 5.0, depth) * 0.5, 0.0, 1.0);
  vTint = uGradient < 0.5 ? depthTint : uGradient < 1.5 ? smoothstep(-0.42, 0.42, s) : clamp(v * 0.5 + 0.5, 0.0, 1.0);
  if (intensity < 0.0005) position = vec2(-1e4);
  gl_Position = vec4(position / uViewport * 2.0 - 1.0, 0.0, 1.0);
}`;

      const DUST_VERTEX = `${HEADER}
uniform mat4 uViewProj;
uniform vec2 uViewport;
uniform float uDpr;
uniform float uTime;
uniform float uSize;
uniform float uFocus;
uniform float uDof;
uniform float uMaxCoc;
uniform float uFocal;
uniform float uIntro;
uniform float uSparkle;
uniform float uScale;
uniform float uGradient;
uniform float uGain;

out vec2 vLocal;
out float vRadius;
out float vSegment;
out vec3 vLight;
out float vTint;

float hash11(float n) {
  return fract(sin(n * 91.3458) * 47453.5453);
}

void main() {
  float id = float(gl_InstanceID);
  vec3 seed = vec3(hash11(id * 1.37 + 0.3), hash11(id * 2.91 + 1.7), hash11(id * 4.17 + 2.9));
  vec3 box = vec3(9.0, 5.4, 6.0);
  vec3 p = (seed - 0.5) * box;
  p.z -= 0.6;
  p += 0.18 * vec3(sin(uTime * 0.21 + seed.x * 40.0), sin(uTime * 0.17 + seed.y * 40.0), sin(uTime * 0.13 + seed.z * 40.0));
  p *= mix(1.0, uScale, 0.5);
  vec4 clip = uViewProj * vec4(p, 1.0);
  float depth = clip.w;
  vec2 px = (clip.xy / clip.w * 0.5 + 0.5) * uViewport;
  float size = uSize * mix(0.5, 1.4, hash11(id * 7.7));
  float baseRadius = max(0.5 * size * uDpr * uFocal / max(depth, 0.1), 0.45);
  float coc = min(uDof * abs(1.0 - uFocus / max(depth, 0.1)) * uViewport.y * 0.035, uMaxCoc * uDpr * 1.6);
  float radius = baseRadius + coc;
  float spill = max(10.0 * uDpr, baseRadius);
  float energy = pow(baseRadius / min(radius, spill), 0.9) * pow(min(1.0, spill / radius), 2.0);
  float twinkle = pow(max(sin(uTime * (0.8 + 1.6 * seed.y) * 2.0 + seed.z * 50.0), 0.0), 8.0);
  float intensity = energy * (0.35 + 0.65 * twinkle) * mix(0.4, 1.0, seed.x) * smoothstep(0.3, 1.0, uIntro) * (depth > 0.2 ? 1.0 : 0.0);
  vec2 corner = vec2(gl_VertexID == 1 || gl_VertexID == 3 ? 1.0 : 0.0, gl_VertexID >= 2 ? 1.0 : 0.0) * 2.0 - 1.0;
  vec2 position = px + corner * radius;
  vLocal = corner * radius;
  vRadius = radius;
  vSegment = 0.0;
  vLight = vec3(intensity * 0.8 * uGain, 0.3 + 0.6 * twinkle * uSparkle, coc / max(radius, 1e-3));
  vTint = uGradient < 0.5 ? 0.45 + 0.55 * seed.y : seed.y;
  gl_Position = vec4(position / uViewport * 2.0 - 1.0, 0.0, 1.0);
}`;

      const DOT_FRAGMENT = `${HEADER}
uniform vec3 uGlowColor;
uniform vec3 uLineColor;
uniform vec3 uSecondaryColor;
in vec2 vLocal;
in float vRadius;
in float vSegment;
in vec3 vLight;
in float vTint;
out vec4 outColor;
void main() {
  float along = clamp(vLocal.x, 0.0, vSegment);
  float d = length(vec2(vLocal.x - along, vLocal.y));
  float rho = d / max(vRadius, 1e-3);
  if (rho > 1.0) discard;
  float soft = clamp(2.6 / max(vRadius, 1e-3), 0.14, 1.0);
  float disk = 1.0 - smoothstep(1.0 - soft, 1.0, rho);
  float bokeh = disk * (0.94 + 0.08 * smoothstep(0.55, 0.95, rho));
  float core = exp(-rho * rho * 3.2);
  float shape = mix(core, bokeh, smoothstep(0.25, 0.7, vLight.z));
  vec3 color = mix(mix(uGlowColor, uSecondaryColor, vTint), uLineColor, vLight.y);
  outColor = vec4(color * shape * vLight.x, shape * vLight.x);
}`;

      const FULLSCREEN = `${HEADER}
out vec2 vUv;
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  vUv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`;

      const BRIGHT_FRAGMENT = `${HEADER}
uniform sampler2D uSource;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
vec3 pick(vec2 uv) {
  vec3 c = texture(uSource, uv).rgb;
  float peak = max(max(c.r, c.g), c.b);
  return c * smoothstep(0.35, 1.2, peak);
}
void main() {
  vec2 o = uTexel;
  vec3 c = pick(vUv + vec2(-o.x, -o.y)) + pick(vUv + vec2(o.x, -o.y)) + pick(vUv + vec2(-o.x, o.y)) + pick(vUv + vec2(o.x, o.y));
  outColor = vec4(c * 0.25, 1.0);
}`;

      const DOWN_FRAGMENT = `${HEADER}
uniform sampler2D uSource;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 o = uTexel;
  vec3 c = texture(uSource, vUv).rgb * 4.0;
  c += texture(uSource, vUv + vec2(-o.x, -o.y)).rgb;
  c += texture(uSource, vUv + vec2(o.x, -o.y)).rgb;
  c += texture(uSource, vUv + vec2(-o.x, o.y)).rgb;
  c += texture(uSource, vUv + vec2(o.x, o.y)).rgb;
  outColor = vec4(c / 8.0, 1.0);
}`;

      const UP_FRAGMENT = `${HEADER}
uniform sampler2D uSource;
uniform vec2 uTexel;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 o = uTexel;
  vec3 c = texture(uSource, vUv + vec2(-o.x * 2.0, 0.0)).rgb;
  c += texture(uSource, vUv + vec2(-o.x, o.y)).rgb * 2.0;
  c += texture(uSource, vUv + vec2(0.0, o.y * 2.0)).rgb;
  c += texture(uSource, vUv + vec2(o.x, o.y)).rgb * 2.0;
  c += texture(uSource, vUv + vec2(o.x * 2.0, 0.0)).rgb;
  c += texture(uSource, vUv + vec2(o.x, -o.y)).rgb * 2.0;
  c += texture(uSource, vUv + vec2(0.0, -o.y * 2.0)).rgb;
  c += texture(uSource, vUv + vec2(-o.x, -o.y)).rgb * 2.0;
  outColor = vec4(c / 12.0, 1.0);
}`;

      const COMPOSITE_FRAGMENT = `${HEADER}
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uGlow;
uniform float uBrightness;
uniform float uLightMode;
uniform float uGrain;
uniform float uVignette;
uniform float uFrame;
uniform vec2 uView;
uniform float uDpr;
in vec2 vUv;
out vec4 outColor;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float smoother(float x) {
  x = clamp(x, 0.0, 1.0);
  return x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
}

void main() {
  vec4 scene = texture(uScene, vUv);
  vec3 bloom = texture(uBloom, vUv).rgb;
  vec3 light = (scene.rgb + bloom * uGlow) * uBrightness;
  float reach = max(uVignette * 0.3, 1e-4);
  float mask = uVignette > 0.0 ? smoother(vUv.x / reach) * smoother((1.0 - vUv.x) / reach) * smoother(vUv.y / reach) * smoother((1.0 - vUv.y) / reach) : 1.0;
  vec2 cell = floor(vUv * uView / max(uDpr, 1.0));
  float grain = hash(cell + uFrame * 17.31) + hash(cell * 1.31 + uFrame * 3.7 + 9.1) - 1.0;
  vec3 color = (1.0 - exp(-light * 1.25)) * mask;
  float peak = max(color.r, max(color.g, color.b));
  color = max(color + grain * uGrain * (0.25 + 0.75 * sqrt(peak)), 0.0);
  outColor = vec4(color, max(color.r, max(color.g, color.b)));
}`;

      const SHAPE_UNIFORMS = ["uTime","uTwist","uRoll","uWaves","uWidth","uRibbon","uOrient","uScale","uPlace","uVolume"];
      const DOT_UNIFORMS = SHAPE_UNIFORMS.concat([
        "uViewProj","uEye","uViewport","uDpr","uFibers","uDots","uFlow","uSize","uFocus","uDof",
        "uMaxCoc","uFocal","uIntro","uPulse","uHover","uPart","uDotLength","uSparkle","uDepthSpread",
        "uGain","uTips","uTint","uGradient","uFold","uGlowColor","uLineColor","uSecondaryColor"
      ]);
      const DUST_UNIFORMS = [
        "uViewProj","uViewport","uDpr","uTime","uSize","uFocus","uDof","uMaxCoc","uFocal","uIntro",
        "uSparkle","uScale","uGradient","uGain","uGlowColor","uLineColor","uSecondaryColor"
      ];
      const PASS_UNIFORMS = ["uSource","uTexel"];
      const COMPOSITE_UNIFORMS = ["uScene","uBloom","uGlow","uBrightness","uLightMode","uGrain","uVignette","uFrame","uView","uDpr"];

      const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
      const compile = (gl, type, source) => {
        const sh = gl.createShader(type);
        if (!sh) return null;
        gl.shaderSource(sh, source);
        gl.compileShader(sh);
        if (gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return sh;
        gl.deleteShader(sh);
        return null;
      };
      const link = (gl, vs, fs, names) => {
        const v = compile(gl, gl.VERTEX_SHADER, vs);
        const f = compile(gl, gl.FRAGMENT_SHADER, fs);
        const p = gl.createProgram();
        if (!v || !f || !p) return null;
        gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
        gl.deleteShader(v); gl.deleteShader(f);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { gl.deleteProgram(p); return null; }
        const uniforms = {};
        for (let i = 0; i < names.length; i++) uniforms[names[i]] = gl.getUniformLocation(p, names[i]);
        return { program: p, uniforms };
      };
      const frustum = (fov, aspect, near, far) => {
        const f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
        return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
      };
      const multiply = (a, b) => {
        const out = new Array(16);
        for (let col = 0; col < 4; col++) {
          for (let row = 0; row < 4; row++) {
            out[col * 4 + row] = a[row] * b[col * 4] + a[4 + row] * b[col * 4 + 1] + a[8 + row] * b[col * 4 + 2] + a[12 + row] * b[col * 4 + 3];
          }
        }
        return out;
      };
      const orientation = (yaw, pitch, roll) => {
        const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
        const ry = [cy, 0, -sy, 0, 1, 0, sy, 0, cy];
        const rx = [1, 0, 0, 0, cp, sp, 0, -sp, cp];
        const rz = [cr, sr, 0, -sr, cr, 0, 0, 0, 1];
        const mul = (a, b) => {
          const out = new Array(9);
          for (let col = 0; col < 3; col++) {
            for (let row = 0; row < 3; row++) {
              out[col * 3 + row] = a[row] * b[col * 3] + a[3 + row] * b[col * 3 + 1] + a[6 + row] * b[col * 3 + 2];
            }
          }
          return out;
        };
        return mul(rz, mul(rx, ry));
      };
      const applyMat3 = (m, v) => [
        m[0] * v[0] + m[3] * v[1] + m[6] * v[2],
        m[1] * v[0] + m[4] * v[1] + m[7] * v[2],
        m[2] * v[0] + m[5] * v[1] + m[8] * v[2]
      ];

      const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false });
      if (!gl) return;

      const floatTargets = !!gl.getExtension("EXT_color_buffer_float");
      const dots = link(gl, DOT_VERTEX, DOT_FRAGMENT, DOT_UNIFORMS);
      const dust = link(gl, DUST_VERTEX, DOT_FRAGMENT, DUST_UNIFORMS);
      const bright = link(gl, FULLSCREEN, BRIGHT_FRAGMENT, PASS_UNIFORMS);
      const down = link(gl, FULLSCREEN, DOWN_FRAGMENT, PASS_UNIFORMS);
      const up = link(gl, FULLSCREEN, UP_FRAGMENT, PASS_UNIFORMS);
      const composite = link(gl, FULLSCREEN, COMPOSITE_FRAGMENT, COMPOSITE_UNIFORMS);
      if (!dots || !dust || !bright || !down || !up || !composite) return;

      const format = floatTargets ? gl.RGBA16F : gl.RGBA8;
      const makeTarget = () => ({ texture: null, framebuffer: gl.createFramebuffer(), width: 0, height: 0 });
      const allocate = (target, width, height) => {
        if (target.texture && target.width === width && target.height === height) return;
        if (target.texture) gl.deleteTexture(target.texture);
        const texture = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
        target.texture = texture; target.width = width; target.height = height;
      };
      const scene = makeTarget();
      const chain = Array.from({ length: BLOOM_LEVELS }, makeTarget);
      const vao = gl.createVertexArray();

      const reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
      const state = {
        time: 0, roll: 0, flow: 0, frame: 0,
        intro: settings.intro && !reduce ? 0 : INTRO_SECONDS,
        width: 1, height: 1, fit: 1,
        glow: [234 / 255, 179 / 255, 8 / 255],
        line: [223 / 255, 244 / 255, 255 / 255],
        secondary: [255 / 255, 193 / 255, 0 / 255],
        pointer: { x: 0, y: 0, inside: false },
        hover: { x: 0, y: 0, presence: 0, placed: false },
        look: { x: 0, y: 0, vx: 0, vy: 0 },
        focus: CAMERA,
        pulse: { s: 0, age: 9, strength: 0, ribbon: 0 },
        camera: null
      };
      let raf = 0, last = 0;

      const centerLocal = (s, t, ribbon, waves) => {
        const place = PLACEMENTS[ribbon], ph = place[3], x = s * RIBBON_LENGTH;
        const y = waves * (0.52 * Math.sin(x * 0.43 + t * 0.31 + ph) + 0.26 * Math.sin(x * 0.79 - t * 0.23 + 1.3 + ph * 0.7)) + place[0] + x * place[2];
        const z = waves * 0.65 * Math.sin(x * 0.33 + t * 0.19 + 0.7 + ph * 1.3) + place[1];
        return [x, y, z];
      };
      const cameraFor = s => {
        const aspect = state.width / Math.max(state.height, 1);
        const eye = [0, 0, CAMERA];
        const projection = frustum(FOV, aspect, 0.1, 60);
        const view = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -eye[0], -eye[1], -eye[2], 1];
        const orient = orientation(s.perspective * 0.85 + state.look.x * 0.22, 0.12 - state.look.y * 0.14, s.rotation);
        return { eye, viewProj: multiply(projection, view), orient };
      };
      const screenOf = (camera, world) => {
        const m = camera.viewProj;
        const x = m[0] * world[0] + m[4] * world[1] + m[8] * world[2] + m[12];
        const y = m[1] * world[0] + m[5] * world[1] + m[9] * world[2] + m[13];
        const w = m[3] * world[0] + m[7] * world[1] + m[11] * world[2] + m[15];
        return { x: ((x / w) * 0.5 + 0.5) * state.width, y: (0.5 - (y / w) * 0.5) * state.height, depth: w };
      };
      const nearestOnRibbon = (s, px, py) => {
        const camera = state.camera;
        if (!camera) return null;
        let best = null;
        for (let ribbon = 0; ribbon < s.layers; ribbon++) {
          for (let i = 0; i <= 96; i++) {
            const u = i / 96 - 0.5;
            const local = centerLocal(u, state.time, ribbon, s.waves).map(c => c * s.scale * state.fit);
            const world = applyMat3(camera.orient, local);
            const screen = screenOf(camera, world);
            const gap = Math.hypot(screen.x - px, screen.y - py);
            if (!best || gap < best.gap) best = { gap, s: u, ribbon, depth: screen.depth };
          }
        }
        return best;
      };

      const drawPass = (program, target, source, texel) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
        gl.viewport(0, 0, target.width, target.height);
        gl.useProgram(program.program);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, source.texture);
        gl.uniform1i(program.uniforms.uSource, 0);
        gl.uniform2f(program.uniforms.uTexel, texel[0], texel[1]);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      };

      const render = () => {
        const s = settings;
        const camera = cameraFor(s);
        state.camera = camera;
        const ratio = canvas.height / Math.max(state.height, 1);
        const intro = reduce ? 1 : clamp(state.intro / INTRO_SECONDS, 0, 1);
        const introEase = 1 - Math.pow(1 - intro, 3);

        allocate(scene, canvas.width, canvas.height);
        gl.bindVertexArray(vao);
        gl.bindFramebuffer(gl.FRAMEBUFFER, scene.framebuffer);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);

        const dotsPerFiber = Math.round(150 * s.density);
        const blurCap = 22 * clamp(Math.sqrt(56000 / (s.threads * dotsPerFiber * s.layers)), 0.45, 1);
        const area = Math.pow(Math.max(0.8 * s.thickness, 0.45), 2) / 0.64;
        const load = Math.pow((s.threads / 72) * s.density * area, -0.75);
        gl.useProgram(dots.program);
        const u = dots.uniforms;
        gl.uniform1f(u.uTime, state.time);
        gl.uniform1f(u.uTwist, s.twist);
        gl.uniform1f(u.uRoll, state.roll);
        gl.uniform1f(u.uWaves, s.waves);
        gl.uniform1f(u.uWidth, 0.62 * s.spread);
        gl.uniformMatrix3fv(u.uOrient, false, camera.orient);
        gl.uniform1f(u.uScale, s.scale * state.fit);
        gl.uniformMatrix4fv(u.uViewProj, false, camera.viewProj);
        gl.uniform3f(u.uEye, camera.eye[0], camera.eye[1], camera.eye[2]);
        gl.uniform2f(u.uViewport, canvas.width, canvas.height);
        gl.uniform1f(u.uDpr, ratio);
        gl.uniform1f(u.uFibers, s.threads);
        gl.uniform1f(u.uDots, dotsPerFiber);
        gl.uniform1f(u.uFlow, state.flow);
        gl.uniform1f(u.uSize, 1.6 * s.thickness);
        gl.uniform1f(u.uFocus, state.focus);
        gl.uniform1f(u.uDof, s.depthOfField);
        gl.uniform1f(u.uMaxCoc, blurCap);
        gl.uniform1f(u.uFocal, CAMERA);
        gl.uniform1f(u.uIntro, introEase);
        gl.uniform4f(u.uPulse, state.pulse.s, state.pulse.age, state.pulse.strength, state.pulse.ribbon);
        gl.uniform4f(u.uHover, state.hover.x * ratio, (state.height - state.hover.y) * ratio, 140 * ratio, state.hover.presence * s.mouseStrength);
        gl.uniform1f(u.uPart, 0);
        gl.uniform1f(u.uDotLength, s.dotLength);
        gl.uniform1f(u.uSparkle, s.sparkle);
        gl.uniform1f(u.uDepthSpread, 0.12);
        gl.uniform1f(u.uVolume, s.volume);
        gl.uniform3f(u.uGlowColor, state.glow[0], state.glow[1], state.glow[2]);
        gl.uniform3f(u.uLineColor, state.line[0], state.line[1], state.line[2]);
        gl.uniform3f(u.uSecondaryColor, state.secondary[0], state.secondary[1], state.secondary[2]);
        gl.uniform1f(u.uTips, s.tips);
        gl.uniform1f(u.uGradient, s.gradient);
        gl.uniform1f(u.uFold, s.foldGlow);
        for (let ribbon = 0; ribbon < s.layers; ribbon++) {
          const place = PLACEMENTS[ribbon];
          gl.uniform1f(u.uRibbon, ribbon);
          gl.uniform4f(u.uPlace, place[0], place[1], place[2], place[3]);
          gl.uniform1f(u.uGain, RIBBON_GAIN[ribbon] * load);
          gl.uniform1f(u.uTint, RIBBON_TINT[ribbon]);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, s.threads * dotsPerFiber);
        }

        const dustCount = Math.round(420 * s.particles);
        if (dustCount > 0) {
          gl.useProgram(dust.program);
          const d = dust.uniforms;
          gl.uniformMatrix4fv(d.uViewProj, false, camera.viewProj);
          gl.uniform2f(d.uViewport, canvas.width, canvas.height);
          gl.uniform1f(d.uDpr, ratio);
          gl.uniform1f(d.uTime, state.time);
          gl.uniform1f(d.uSize, 2.2 * s.thickness);
          gl.uniform1f(d.uFocus, state.focus);
          gl.uniform1f(d.uDof, s.depthOfField);
          gl.uniform1f(d.uMaxCoc, 22);
          gl.uniform1f(d.uFocal, CAMERA);
          gl.uniform1f(d.uIntro, introEase);
          gl.uniform1f(d.uSparkle, s.sparkle);
          gl.uniform1f(d.uScale, s.scale * state.fit);
          gl.uniform1f(d.uGradient, s.gradient);
          gl.uniform1f(d.uGain, 1 / s.thickness);
          gl.uniform3f(d.uGlowColor, state.glow[0], state.glow[1], state.glow[2]);
          gl.uniform3f(d.uLineColor, state.line[0], state.line[1], state.line[2]);
          gl.uniform3f(d.uSecondaryColor, state.secondary[0], state.secondary[1], state.secondary[2]);
          gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, dustCount);
        }
        gl.disable(gl.BLEND);

        chain.forEach((target, index) => {
          allocate(target, Math.max(1, Math.round(canvas.width / Math.pow(2, index + 1))), Math.max(1, Math.round(canvas.height / Math.pow(2, index + 1))));
        });
        drawPass(bright, chain[0], scene, [0.5 / scene.width, 0.5 / scene.height]);
        for (let i = 1; i < BLOOM_LEVELS; i++) {
          drawPass(down, chain[i], chain[i - 1], [1 / chain[i - 1].width, 1 / chain[i - 1].height]);
        }
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        for (let i = BLOOM_LEVELS - 1; i > 0; i--) {
          drawPass(up, chain[i - 1], chain[i], [0.5 / chain[i].width, 0.5 / chain[i].height]);
        }
        gl.disable(gl.BLEND);

        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.useProgram(composite.program);
        const c = composite.uniforms;
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, scene.texture);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, chain[0].texture);
        gl.uniform1i(c.uScene, 0);
        gl.uniform1i(c.uBloom, 1);
        gl.uniform1f(c.uGlow, s.glow);
        gl.uniform1f(c.uBrightness, s.brightness);
        gl.uniform1f(c.uLightMode, 0);
        gl.uniform1f(c.uGrain, s.grain);
        gl.uniform1f(c.uVignette, s.vignette);
        gl.uniform1f(c.uFrame, state.frame % 977);
        gl.uniform2f(c.uView, canvas.width, canvas.height);
        gl.uniform1f(c.uDpr, ratio);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
        gl.bindVertexArray(null);
      };

      const resize = () => {
        const width = Math.max(1, window.innerWidth);
        const height = Math.max(1, window.innerHeight);
        const baseDpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.0 : 1.25);
        const longest = Math.max(width, height) * baseDpr;
        const ratio = longest > MAX_RENDER_DIM ? (baseDpr * MAX_RENDER_DIM) / longest : baseDpr;
        const pw = Math.max(1, Math.round(width * ratio));
        const ph = Math.max(1, Math.round(height * ratio));
        if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
        state.width = width; state.height = height;
        state.fit = clamp(width / height / 1.5, 0.6, 1);
        if (currentTheme === "fibers") wake(false);
      };

      const frame = now => {
        raf = 0;
        if (document.hidden || currentTheme !== "fibers" || document.body.classList.contains("fx-off")) return;
        if (window.__bgPauseUntil && now < window.__bgPauseUntil) { last = now; raf = requestAnimationFrame(frame); return; }
        const s = settings;
        const elapsed = last ? (now - last) / 1000 : 1 / 60;
        const dt = Math.min(0.05, elapsed);
        last = now;
        if (!reduce) {
          state.frame += 1;
          state.time += dt * s.speed;
          state.roll += dt * s.speed * s.rollSpeed;
          state.flow += dt * s.flow * 12;
          state.intro += Math.min(elapsed, 1);
        } else {
          state.intro = INTRO_SECONDS;
        }
        state.pulse.age += dt;
        state.pulse.strength = Math.pow(Math.max(0, 1 - state.pulse.age / 1.8), 2);

        const active = s.mouseInteraction && state.pointer.inside && !reduce;
        if (active && !state.hover.placed) {
          state.hover.x = state.pointer.x; state.hover.y = state.pointer.y; state.hover.placed = true;
        }
        state.hover.x += (state.pointer.x - state.hover.x) * (1 - Math.exp(-dt / 0.08));
        state.hover.y += (state.pointer.y - state.hover.y) * (1 - Math.exp(-dt / 0.08));
        const goal = active ? 1 : 0;
        state.hover.presence += (goal - state.hover.presence) * (1 - Math.exp(-dt / (goal > state.hover.presence ? 0.3 : 0.6)));
        if (!active && state.hover.presence < 0.001) state.hover.placed = false;

        const lookX = active ? (state.pointer.x / state.width - 0.5) * 0.5 : 0;
        const lookY = active ? (0.5 - state.pointer.y / state.height) * 0.5 : 0;
        state.look.vx += (30 * (lookX - state.look.x) - 11 * state.look.vx) * dt;
        state.look.vy += (30 * (lookY - state.look.y) - 11 * state.look.vy) * dt;
        state.look.x += state.look.vx * dt;
        state.look.y += state.look.vy * dt;

        let focusGoal = CAMERA;
        if (active) {
          const near = nearestOnRibbon(s, state.hover.x, state.hover.y);
          if (near) focusGoal = CAMERA + (near.depth - CAMERA) * state.hover.presence;
        }
        state.focus += (focusGoal - state.focus) * (1 - Math.exp(-dt / 0.35));

        render();
        raf = requestAnimationFrame(frame);
      };

      function wake(replayIntro) {
        if (replayIntro && !reduce) state.intro = 0;
        if (!raf && !document.hidden && currentTheme === "fibers" && !document.body.classList.contains("fx-off")) {
          last = 0;
          raf = requestAnimationFrame(frame);
        }
      }

      window.prewarmGhostFibersTheme = function() {
        if (gl.isContextLost()) return;
        state.intro = INTRO_SECONDS;
        resize();
        render();
      };
      window.wakeGhostFibersTheme = function(replayIntro) {
        state.intro = INTRO_SECONDS;
        resize();
        wake(false);
      };

      window.addEventListener("pointermove", e => {
        if (currentTheme !== "fibers") return;
        state.pointer.x = e.clientX; state.pointer.y = e.clientY; state.pointer.inside = true;
        wake(false);
      }, { passive: true });
      window.addEventListener("pointerdown", e => {
        if (currentTheme !== "fibers" || e.button !== 0 || reduce) return;
        if (e.target instanceof Element && e.target.closest('a, button, input, textarea, select, label, [role="button"]')) return;
        const near = nearestOnRibbon(settings, e.clientX, e.clientY);
        if (near) state.pulse = { s: near.s, age: 0, strength: 1, ribbon: near.ribbon };
        wake(false);
      });
      document.documentElement.addEventListener("pointerleave", () => { state.pointer.inside = false; });
      document.addEventListener("visibilitychange", () => wake(false));
      window.addEventListener("resize", resize, { passive: true });

      resize();
      if (currentTheme === "fibers") wake(true);
    })();

    /* =========================================================================
       HỒ TRĂNG SHINKAI 2D — MULTIPLANE PAINTERLY CANVAS ENGINE
       (Fixed parallax sign across all layers, smooth color/alpha lerping,
        framerate-independent fireflies, seamless cloud wrap, film-grain tooth)
       ========================================================================= */
    (function initShinkaiMoonLakeTheme() {
      const stage = document.getElementById("shinkaiStage");
      const canvas = document.getElementById("shinkaiCanvas");
      if (!stage || !canvas) return;
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) return;

      const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const MOOD_STORAGE_KEY = (typeof APP_CONFIG !== "undefined" && APP_CONFIG.STORAGE_KEY ? APP_CONFIG.STORAGE_KEY : "studyhub") + "_shinkai_mood";

      const PALETTES = {
        dawn: {
          skyTop: [22, 48, 88],
          skyMid: [74, 124, 172],
          skyLow: [232, 182, 148],
          horGlow: [255, 224, 186],
          moonCore: [255, 250, 240],
          moonHalo: [255, 222, 192],
          cloudLit: [255, 232, 210],
          cloudShade: [96, 128, 166],
          mtnFar: [82, 114, 148],
          mtnMid: [46, 72, 106],
          mtnNear: [22, 40, 66],
          reedCol: [16, 28, 48],
          lakeTop: [148, 144, 156],
          lakeDeep: [24, 44, 74],
          glint: [255, 238, 214],
          petalCol: [255, 224, 214],
          starAlpha: 0.16,
          fireflyAlpha: 0.0,
          dayWarmth: 1.0,
          peopleAlpha: 1.0,
          birdAlpha: 1.0,
          petalAlpha: 0.72,
          moonAlpha: 0.86,
          villageAlpha: 0.12
        },
        dusk: {
          skyTop: [18, 24, 66],
          skyMid: [84, 54, 114],
          skyLow: [238, 128, 92],
          horGlow: [255, 180, 112],
          moonCore: [255, 244, 224],
          moonHalo: [255, 194, 144],
          cloudLit: [255, 184, 134],
          cloudShade: [68, 44, 92],
          mtnFar: [70, 50, 92],
          mtnMid: [40, 30, 66],
          mtnNear: [20, 16, 40],
          reedCol: [14, 10, 28],
          lakeTop: [162, 92, 96],
          lakeDeep: [22, 18, 46],
          glint: [255, 212, 164],
          petalCol: [255, 196, 154],
          starAlpha: 0.56,
          fireflyAlpha: 0.68,
          dayWarmth: 0.92,
          peopleAlpha: 1.0,
          birdAlpha: 0.88,
          petalAlpha: 0.62,
          moonAlpha: 0.96,
          villageAlpha: 0.72
        },
        night: {
          skyTop: [7, 15, 34],
          skyMid: [16, 36, 74],
          skyLow: [44, 78, 128],
          horGlow: [88, 138, 194],
          moonCore: [252, 249, 238],
          moonHalo: [172, 206, 255],
          cloudLit: [184, 210, 244],
          cloudShade: [20, 36, 66],
          mtnFar: [26, 48, 82],
          mtnMid: [15, 28, 54],
          mtnNear: [8, 16, 34],
          reedCol: [5, 11, 22],
          lakeTop: [32, 60, 98],
          lakeDeep: [6, 13, 26],
          glint: [226, 238, 255],
          petalCol: [210, 226, 248],
          starAlpha: 1.0,
          fireflyAlpha: 0.88,
          dayWarmth: 0.0,
          peopleAlpha: 0.0,
          birdAlpha: 0.0,
          petalAlpha: 0.0,
          moonAlpha: 0.98,
          villageAlpha: 0.92
        }
      };

      function detectInitialMood() {
        try {
          const saved = localStorage.getItem(MOOD_STORAGE_KEY);
          if (saved && PALETTES[saved]) return saved;
        } catch (e) {}
        const h = new Date().getHours();
        if (h >= 5 && h < 11) return "dawn";
        if (h >= 11 && h < 18) return "dusk";
        return "night";
      }

      function clonePalette(p) {
        const out = {};
        for (const k in p) out[k] = Array.isArray(p[k]) ? p[k].slice() : p[k];
        return out;
      }

      function lerp(a, b, t) { return a + (b - a) * t; }
      function lerpArr(cur, tgt, t) {
        cur[0] += (tgt[0] - cur[0]) * t;
        cur[1] += (tgt[1] - cur[1]) * t;
        cur[2] += (tgt[2] - cur[2]) * t;
      }
      function rgb(arr, a) {
        return "rgba(" + Math.round(arr[0]) + "," + Math.round(arr[1]) + "," + Math.round(arr[2]) + "," + (a === undefined ? 1 : a) + ")";
      }

      let targetMood = detectInitialMood();
      const curPal = clonePalette(PALETTES[targetMood]);

      function syncMoodUI() {
        document.documentElement.setAttribute("data-shinkai-mood", targetMood);
        const tabs = document.querySelectorAll("[data-shinkai-pick]");
        for (let i = 0; i < tabs.length; i++) {
          const isAct = tabs[i].getAttribute("data-shinkai-pick") === targetMood;
          if (tabs[i].classList.contains("shinkai-mood-tab")) {
            tabs[i].setAttribute("aria-pressed", String(isAct));
          } else {
            tabs[i].classList.toggle("active", isAct);
          }
        }
      }

      function setShinkaiMood(mood, save) {
        if (!PALETTES[mood]) return;
        targetMood = mood;
        syncMoodUI();
        if (save !== false) {
          try { localStorage.setItem(MOOD_STORAGE_KEY, mood); } catch (e) {}
        }
      }

      document.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-shinkai-pick]");
        if (!btn) return;
        setShinkaiMood(btn.getAttribute("data-shinkai-pick"), true);
      });
      syncMoodUI();

      function mulberry32(seed) {
        return function() {
          let t = (seed += 0x6d2b79f5);
          t = Math.imul(t ^ (t >>> 15), t | 1);
          t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      }
      const rand = mulberry32(202612);

      // Stars + subtle lake star pinpricks
      const stars = Array.from({ length: 74 }, () => ({
        x: rand(),
        y: rand() * 0.56,
        r: 0.65 + rand() * 1.45,
        phase: rand() * Math.PI * 2,
        speed: 1.0 + rand() * 2.0,
        isDiamond: rand() > 0.80,
        warm: rand() > 0.56
      }));

      // Stratospheric Shinkai cirrus streaks (breaks flat gradient sky)
      const cirrusStreaks = Array.from({ length: 6 }, (_, i) => ({
        x: 0.08 + i * 0.18 + rand() * 0.06,
        y: 0.10 + rand() * 0.28,
        len: 0.16 + rand() * 0.16,
        tilt: -0.08 - rand() * 0.09,
        speed: 0.0018 + rand() * 0.0014,
        alpha: 0.14 + rand() * 0.10
      }));

      // Layered Shinkai clouds
      const clouds = [
        { x: 0.10, y: 0.28, scale: 1.12, speed: 0.0038, depth: 0.34, puffs: [[-62,8,28],[-28,-2,38],[14,-6,44],[58,2,34],[92,12,24]] },
        { x: 0.56, y: 0.41, scale: 1.28, speed: 0.0052, depth: 0.52, puffs: [[-76,10,26],[-36,0,36],[8,-8,46],[52,-1,38],[94,8,28],[124,14,20]] },
        { x: 0.88, y: 0.23, scale: 0.90, speed: 0.0030, depth: 0.26, puffs: [[-48,6,24],[-14,-4,34],[26,-2,32],[60,8,22]] },
        { x: 0.34, y: 0.46, scale: 1.02, speed: 0.0044, depth: 0.44, puffs: [[-52,8,22],[-18,0,30],[22,-4,34],[58,4,26],[86,10,18]] }
      ];

      // Distant far-shore village lights (adds quiet human scale at Dusk & Night)
      const villageLights = [
        { x: 0.58, offY: -3, r: 1.5, phase: 0.4 },
        { x: 0.605, offY: -2, r: 1.2, phase: 1.9 },
        { x: 0.628, offY: -4, r: 1.4, phase: 3.1 },
        { x: 0.77, offY: -3, r: 1.3, phase: 2.2 },
        { x: 0.79, offY: -2, r: 1.1, phase: 4.5 }
      ];

      // Foreground swaying reeds
      const reeds = [];
      for (let i = 0; i < 16; i++) {
        const leftSide = i < 9;
        reeds.push({
          x: leftSide ? 0.01 + rand() * 0.16 : 0.84 + rand() * 0.15,
          height: 0.085 + rand() * 0.125,
          lean: (leftSide ? 1 : -1) * (8 + rand() * 20),
          phase: rand() * Math.PI * 2,
          thickness: 1.35 + rand() * 1.5,
          hasPlume: rand() > 0.42
        });
      }

      // Framerate-independent fireflies (anchored to baseY so they never drift off-screen)
      const fireflies = Array.from({ length: 16 }, () => ({
        x: rand(),
        baseY: 0.60 + rand() * 0.30,
        vx: (rand() - 0.5) * 0.0075,
        ampY: 0.014 + rand() * 0.018,
        phase: rand() * Math.PI * 2,
        r: 1.35 + rand() * 1.5
      }));

      // Drifting petals
      const petals = Array.from({ length: 7 }, () => ({
        x: rand(),
        y: rand() * 0.85,
        vx: 0.0075 + rand() * 0.008,
        vy: 0.0038 + rand() * 0.0055,
        rot: rand() * Math.PI * 2,
        vrot: (rand() - 0.5) * 1.6,
        size: 2.1 + rand() * 2.0,
        phase: rand() * Math.PI * 2
      }));

      // Pre-baked sprites & fine anime film grain tile (zero per-frame gradient spam)
      function makeGlowSprite(size, stops) {
        const c = document.createElement("canvas");
        c.width = size; c.height = size;
        const gctx = c.getContext("2d");
        const half = size * 0.5;
        const g = gctx.createRadialGradient(half, half, 0, half, half, half);
        for (const [pos, col] of stops) g.addColorStop(pos, col);
        gctx.fillStyle = g;
        gctx.fillRect(0, 0, size, size);
        return c;
      }

      const fireflySprite = makeGlowSprite(48, [
        [0, "rgba(255,244,196,1)"],
        [0.36, "rgba(255,214,134,0.42)"],
        [1, "rgba(255,214,134,0)"]
      ]);
      const softPuffCool = makeGlowSprite(96, [
        [0, "rgba(218,232,252,0.78)"],
        [0.46, "rgba(182,206,238,0.32)"],
        [1, "rgba(182,206,238,0)"]
      ]);
      const softPuffWarm = makeGlowSprite(96, [
        [0, "rgba(255,224,198,0.82)"],
        [0.46, "rgba(255,188,152,0.34)"],
        [1, "rgba(255,188,152,0)"]
      ]);
      const softPuffDark = makeGlowSprite(96, [
        [0, "rgba(16,26,50,0.58)"],
        [0.52, "rgba(16,26,50,0.22)"],
        [1, "rgba(16,26,50,0)"]
      ]);

      // Pre-baked painterly Moon disc
      const moonCanvas = document.createElement("canvas");
      moonCanvas.width = 256;
      moonCanvas.height = 256;
      const mCtx = moonCanvas.getContext("2d");
      (function buildMoon() {
        const c = 128, r = 112;
        mCtx.save();
        mCtx.beginPath();
        mCtx.arc(c, c, r, 0, Math.PI * 2);
        mCtx.clip();
        const base = mCtx.createRadialGradient(c - 22, c - 24, 12, c, c, r);
        base.addColorStop(0, "#fffdf7");
        base.addColorStop(0.72, "#f9f1df");
        base.addColorStop(1, "#e4d5bc");
        mCtx.fillStyle = base;
        mCtx.fillRect(0, 0, 256, 256);
        const maria = [[94,92,46,0.10],[148,108,38,0.08],[116,154,52,0.09],[164,148,30,0.07],[82,140,32,0.06]];
        for (const [bx, by, br, a] of maria) {
          const g = mCtx.createRadialGradient(bx, by, 2, bx, by, br);
          g.addColorStop(0, "rgba(128,138,162," + a + ")");
          g.addColorStop(1, "rgba(128,138,162,0)");
          mCtx.fillStyle = g;
          mCtx.beginPath();
          mCtx.arc(bx, by, br, 0, Math.PI * 2);
          mCtx.fill();
        }
        const rim = mCtx.createRadialGradient(c + 18, c + 18, r * 0.62, c, c, r);
        rim.addColorStop(0, "rgba(255,255,255,0)");
        rim.addColorStop(0.88, "rgba(255,255,255,0)");
        rim.addColorStop(1, "rgba(255,252,240,0.32)");
        mCtx.fillStyle = rim;
        mCtx.fillRect(0, 0, 256, 256);
        mCtx.restore();
      })();

      const shimmerRows = Array.from({ length: 28 }, (_, i) => ({
        t: i / 27,
        phase: rand() * Math.PI * 2,
        speed: 0.9 + rand() * 1.35,
        offset: (rand() - 0.5) * 0.62,
        len: 0.36 + rand() * 0.62
      }));

      let W = window.innerWidth;
      let H = window.innerHeight;
      let dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      let meteor = { active: false, x: 0.2, y: 0.12, vx: 0.32, vy: 0.13, life: 0, maxLife: 1.05, cooldown: 4.0 };
      const ripples = [];
      let moonPulse = 0;
      let camX = 0, camY = 0, targetCamX = 0, targetCamY = 0;
      let dragging = false, dragX = 0, dragY = 0, movedDist = 0;

      function resize() {
        W = window.innerWidth;
        H = window.innerHeight;
        const maxDpr = W < 768 ? 1.25 : 1.5;
        dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
        canvas.width = Math.max(1, Math.round(W * dpr));
        canvas.height = Math.max(1, Math.round(H * dpr));
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
      }

      function getHorizonY() {
        return H * 0.62 + camY * 10;
      }

      function getMoonPos(time) {
        const isPortrait = W < H * 0.85;
        const bob = reducedMotion ? 0 : Math.sin(time * 0.52) * 3.5;
        return {
          x: W * (isPortrait ? 0.72 : 0.68) + camX * 10,
          y: H * (isPortrait ? 0.24 : 0.27) + bob + camY * 7,
          r: Math.min(W, H) * (isPortrait ? 0.088 : 0.082)
        };
      }

      function isInteractiveTarget(el) {
        return !!(el && el.closest && el.closest("button, a, input, select, textarea, label, .question-card, .side-card, .topbar, .bottom-dock, .sheet-panel, .hub-main, .shinkai-zen-moods"));
      }

      window.addEventListener("pointerdown", (e) => {
        if (currentTheme !== "shinkai" || isInteractiveTarget(e.target)) return;
        dragging = true;
        dragX = e.clientX;
        dragY = e.clientY;
        movedDist = 0;
      }, { passive: true });

      window.addEventListener("pointermove", (e) => {
        if (currentTheme !== "shinkai") return;
        if (dragging) {
          const dx = e.clientX - dragX;
          const dy = e.clientY - dragY;
          movedDist += Math.hypot(dx, dy);
          dragX = e.clientX;
          dragY = e.clientY;
          targetCamX = Math.max(-1, Math.min(1, targetCamX + dx / Math.max(W * 0.45, 220)));
          targetCamY = Math.max(-1, Math.min(1, targetCamY + dy / Math.max(H * 0.55, 240)));
        } else if (e.pointerType === "mouse") {
          targetCamX = ((e.clientX / Math.max(W, 1)) - 0.5) * 0.55;
          targetCamY = ((e.clientY / Math.max(H, 1)) - 0.5) * 0.35;
        }
      }, { passive: true });

      window.addEventListener("pointerup", (e) => {
        if (!dragging) return;
        dragging = false;
        if (currentTheme !== "shinkai") return;
        if (movedDist < 12 && !isInteractiveTarget(e.target)) {
          const horizonY = getHorizonY();
          if (e.clientY > horizonY + 4) {
            ripples.push({ x: e.clientX, y: e.clientY, age: 0, maxAge: 2.8 });
            if (ripples.length > 6) ripples.shift();
          } else {
            moonPulse = 1.0;
          }
        }
      }, { passive: true });

      window.addEventListener("pointercancel", () => { dragging = false; }, { passive: true });

      // UNIFIED PARALLAX: (x - camX * parallax) shifts ridges RIGHT when camX > 0, matching moon/clouds/house/reeds!
      function drawMountainLayer(horizonY, parallax, amp, freq1, freq2, phase, fillStyle, flipY, rimAlpha) {
        const step = Math.max(14, Math.round(W / 52));
        const pts = [];
        const span = Math.max(W, 640);
        for (let x = -24; x <= W + 24; x += step) {
          const nx = (x - camX * parallax) / span;
          const h =
            Math.sin(nx * freq1 + phase) * amp * 0.52 +
            Math.sin(nx * freq2 - phase * 1.4) * amp * 0.26 +
            Math.cos(nx * (freq1 * 2.15) + 0.8) * amp * 0.14 +
            Math.sin(nx * (freq2 * 1.85) + 2.1) * amp * 0.08 +
            amp * 0.88;
          const y = flipY ? horizonY + h * 0.55 : horizonY - Math.max(4, h);
          pts.push([x, y]);
        }

        ctx.beginPath();
        ctx.moveTo(-24, horizonY);
        for (const [x, y] of pts) ctx.lineTo(x, y);
        ctx.lineTo(W + 24, horizonY);
        ctx.closePath();

        if (!flipY && Array.isArray(fillStyle)) {
          const g = ctx.createLinearGradient(0, horizonY - amp * 2.0, 0, horizonY);
          g.addColorStop(0, rgb(fillStyle, 1));
          g.addColorStop(0.68, rgb(fillStyle, 0.96));
          g.addColorStop(1, rgb(curPal.horGlow, 0.24));
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = Array.isArray(fillStyle) ? rgb(fillStyle, 0.32) : fillStyle;
        }
        ctx.fill();

        if (!flipY && rimAlpha > 0) {
          ctx.save();
          ctx.beginPath();
          for (let i = 0; i < pts.length; i++) {
            const [x, y] = pts[i];
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = rgb(curPal.moonHalo, rimAlpha);
          ctx.lineWidth = 1.1;
          ctx.stroke();
          ctx.restore();
        }
      }

      function drawCirrus(horizonY, time) {
        ctx.save();
        for (const st of cirrusStreaks) {
          const drift = reducedMotion ? 0 : time * st.speed;
          const cx = (((st.x + drift) % 1.4) + 1.4) % 1.4 - 0.2;
          const mx = cx * W + camX * 8;
          const my = st.y * horizonY + camY * 4;
          const rx = st.len * W * 0.52;
          const ry = Math.max(5, rx * 0.055);
          ctx.save();
          ctx.translate(mx, my);
          ctx.rotate(st.tilt);
          ctx.scale(1, ry / Math.max(1, rx));
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
          g.addColorStop(0, rgb(curPal.cloudLit, st.alpha * 0.55));
          g.addColorStop(0.55, rgb(curPal.cloudLit, st.alpha * 0.22));
          g.addColorStop(1, rgb(curPal.cloudLit, 0));
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(0, 0, rx, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }

      function drawCloud(cloud, moon, horizonY, time, mirror) {
        const drift = reducedMotion ? 0 : time * cloud.speed;
        const cx = (((cloud.x + drift) % 1.56) + 1.56) % 1.56 - 0.28;
        const x = cx * W + camX * (12 + cloud.depth * 18);
        const rawY = cloud.y * horizonY + camY * (5 + cloud.depth * 6);
        const y = mirror ? horizonY + (horizonY - rawY) * 0.55 : rawY;
        const s = cloud.scale * Math.min(1.12, Math.max(0.66, W / 1020));
        const distMoon = Math.hypot(x - moon.x, rawY - moon.y);
        const moonLight = Math.exp(-distMoon / (Math.min(W, H) * 0.55));

        ctx.save();
        ctx.translate(x, y);
        if (mirror) ctx.scale(1, -0.55);
        ctx.scale(1.56, 0.64);

        ctx.globalAlpha = mirror ? 0.16 : 0.36;
        for (const [px, py, pr] of cloud.puffs) {
          const r = pr * s * 1.2;
          ctx.drawImage(softPuffDark, px * s - r, (py + 7) * s - r, r * 2, r * 2);
        }

        const litAlpha = Math.min(0.82, (mirror ? 0.16 : 0.44) + moonLight * 0.26);
        const warmMix = curPal.dayWarmth;
        if (warmMix > 0.02) {
          ctx.globalAlpha = litAlpha * warmMix;
          for (const [px, py, pr] of cloud.puffs) {
            const r = pr * s * 1.12;
            ctx.drawImage(softPuffWarm, px * s - r, (py - 3) * s - r, r * 2, r * 2);
          }
        }
        if (warmMix < 0.98) {
          ctx.globalAlpha = litAlpha * (1 - warmMix);
          for (const [px, py, pr] of cloud.puffs) {
            const r = pr * s * 1.12;
            ctx.drawImage(softPuffCool, px * s - r, (py - 3) * s - r, r * 2, r * 2);
          }
        }
        ctx.restore();
      }

      function drawBirds(horizonY, time) {
        if (curPal.birdAlpha < 0.03) return;
        const vis = curPal.birdAlpha;
        const prog = reducedMotion ? 0.42 : (((time * 0.02) % 1.38) + 1.38) % 1.38 - 0.19;
        const flockX = prog * W + camX * 16;
        const flockY = horizonY * 0.46 + Math.sin(time * 0.5) * 7 + camY * 6;
        const offsets = [[0,0,1.0,0],[-18,7,0.86,0.7],[-34,-4,0.78,1.5],[-48,10,0.72,2.2],[-14,-12,0.82,2.9]];
        ctx.save();
        ctx.strokeStyle = rgb(curPal.mtnMid, 0.72 * vis);
        ctx.lineCap = "round";
        for (const [ox, oy, sc, ph] of offsets) {
          const bx = flockX + ox, by = flockY + oy;
          const flap = reducedMotion ? 2.4 : Math.sin(time * 5.0 + ph) * 3.4;
          const wing = 6.0 * sc;
          ctx.lineWidth = 1.3 * sc;
          ctx.beginPath();
          ctx.moveTo(bx - wing, by - flap);
          ctx.quadraticCurveTo(bx - wing * 0.45, by - 2.5 * sc - flap * 0.4, bx, by);
          ctx.quadraticCurveTo(bx + wing * 0.45, by - 2.5 * sc - flap * 0.4, bx + wing, by - flap);
          ctx.stroke();
        }
        ctx.restore();
      }

      function drawMilkyWay(horizonY) {
        if (curPal.starAlpha < 0.25) return;
        const vis = Math.max(0, (curPal.starAlpha - 0.25) / 0.75);
        ctx.save();
        ctx.translate(W * 0.36 + camX * 6, horizonY * 0.36 + camY * 4);
        ctx.rotate(-0.46);
        const mwGrad = ctx.createRadialGradient(0, 0, 10, 0, 0, W * 0.46);
        mwGrad.addColorStop(0, "rgba(168,206,255," + (0.12 * vis) + ")");
        mwGrad.addColorStop(0.38, "rgba(128,168,232," + (0.062 * vis) + ")");
        mwGrad.addColorStop(0.75, "rgba(92,132,204," + (0.022 * vis) + ")");
        mwGrad.addColorStop(1, "rgba(92,132,204,0)");
        ctx.scale(1.6, 0.34);
        ctx.fillStyle = mwGrad;
        ctx.beginPath();
        ctx.arc(0, 0, W * 0.46, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      function drawStars(horizonY, time) {
        if (curPal.starAlpha < 0.02) return;
        for (const s of stars) {
          const sx = s.x * W + camX * 4;
          const sy = s.y * horizonY + camY * 3;
          const tw = reducedMotion ? 0.85 : 0.55 + 0.45 * Math.sin(time * s.speed + s.phase);
          const alpha = curPal.starAlpha * tw * (1 - (sy / horizonY) * 0.65);
          if (alpha <= 0.02) continue;
          ctx.fillStyle = s.warm ? "rgba(255,244,224," + alpha + ")" : "rgba(218,236,255," + alpha + ")";
          if (s.isDiamond && s.r > 1.32) {
            const rad = s.r * 2.15;
            ctx.beginPath();
            ctx.moveTo(sx, sy - rad);
            ctx.quadraticCurveTo(sx, sy, sx + rad, sy);
            ctx.quadraticCurveTo(sx, sy, sx, sy + rad);
            ctx.quadraticCurveTo(sx, sy, sx - rad, sy);
            ctx.quadraticCurveTo(sx, sy, sx, sy - rad);
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      function drawMeteor(dt, horizonY) {
        if (reducedMotion || curPal.starAlpha < 0.35) return;
        if (!meteor.active) {
          meteor.cooldown -= dt;
          if (meteor.cooldown <= 0) {
            meteor.active = true;
            meteor.x = 0.10 + Math.random() * 0.44;
            meteor.y = 0.08 + Math.random() * 0.22;
            meteor.vx = 0.28 + Math.random() * 0.12;
            meteor.vy = 0.11 + Math.random() * 0.06;
            meteor.life = 0;
            meteor.maxLife = 0.92 + Math.random() * 0.4;
            meteor.cooldown = 6.5 + Math.random() * 6.0;
          }
          return;
        }
        meteor.life += dt;
        if (meteor.life >= meteor.maxLife) { meteor.active = false; return; }
        const p = meteor.life / meteor.maxLife;
        const fade = Math.sin(p * Math.PI) * curPal.starAlpha;
        const hx = (meteor.x + meteor.vx * meteor.life) * W;
        const hy = (meteor.y + meteor.vy * meteor.life) * horizonY;
        const tx = hx - meteor.vx * W * 0.15;
        const ty = hy - meteor.vy * horizonY * 0.15;
        const grad = ctx.createLinearGradient(hx, hy, tx, ty);
        grad.addColorStop(0, "rgba(255,253,245," + fade + ")");
        grad.addColorStop(0.32, "rgba(210,232,255," + (fade * 0.62) + ")");
        grad.addColorStop(1, "rgba(210,232,255,0)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.65;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(hx, hy);
        ctx.lineTo(tx, ty);
        ctx.stroke();
      }

      function drawMoon(moon) {
        const pulse = 1 + moonPulse * 0.26;
        const outer = ctx.createRadialGradient(moon.x, moon.y, moon.r * 0.5, moon.x, moon.y, moon.r * 3.8 * pulse);
        outer.addColorStop(0, rgb(curPal.moonHalo, 0.26 + moonPulse * 0.12));
        outer.addColorStop(0.38, rgb(curPal.moonHalo, 0.11));
        outer.addColorStop(1, rgb(curPal.moonHalo, 0));
        ctx.fillStyle = outer;
        ctx.beginPath();
        ctx.arc(moon.x, moon.y, moon.r * 3.8 * pulse, 0, Math.PI * 2);
        ctx.fill();

        const inner = ctx.createRadialGradient(moon.x, moon.y, moon.r * 0.78, moon.x, moon.y, moon.r * 1.72 * pulse);
        inner.addColorStop(0, rgb(curPal.moonCore, 0.54));
        inner.addColorStop(1, rgb(curPal.moonHalo, 0));
        ctx.fillStyle = inner;
        ctx.beginPath();
        ctx.arc(moon.x, moon.y, moon.r * 1.72 * pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.globalAlpha = curPal.moonAlpha;
        ctx.drawImage(moonCanvas, moon.x - moon.r, moon.y - moon.r, moon.r * 2, moon.r * 2);
        ctx.restore();
      }

      function drawDistantVillage(horizonY, time, mirror) {
        if (curPal.villageAlpha < 0.04) return;
        ctx.save();
        for (const vl of villageLights) {
          const vx = vl.x * W + camX * 30;
          const vy = mirror ? horizonY - vl.offY * 0.6 + 6 : horizonY + vl.offY;
          const flicker = reducedMotion ? 1 : 0.78 + 0.22 * Math.sin(time * 2.4 + vl.phase);
          const a = curPal.villageAlpha * flicker * (mirror ? 0.36 : 0.88);
          ctx.fillStyle = "rgba(255,214,142," + a + ")";
          ctx.beginPath();
          ctx.arc(vx, vy, mirror ? vl.r * 1.4 : vl.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      function drawLakesideHouse(horizonY, time, mirror) {
        const isPortrait = W < H * 0.85;
        const s = Math.min(1.32, Math.max(0.76, Math.min(W, H) / 570));
        // Locked to mtnNear parallax (+46px) and responsive safe margin on portrait mobile!
        const baseX = isPortrait ? Math.max(76 * s, W * 0.25) : W * 0.23;
        const hx = baseX + camX * 46;
        const hy = horizonY + 1;
        const lamp = (0.28 + 0.72 * curPal.starAlpha) * (reducedMotion ? 1 : 0.94 + 0.06 * Math.sin(time * 2.2));
        const dayVis = curPal.dayWarmth;
        const peopleVis = curPal.peopleAlpha;

        ctx.save();
        ctx.translate(hx, hy);
        if (mirror) ctx.scale(1, -0.55);

        const alphaMul = mirror ? 0.42 : 1;
        const shoreCol = rgb(curPal.mtnNear, alphaMul);
        const wallCol = mirror
          ? rgb(curPal.mtnNear, 0.40)
          : "rgba(" + Math.round(lerp(curPal.mtnNear[0] + 24, 96, dayVis * 0.55)) + "," + Math.round(lerp(curPal.mtnNear[1] + 20, 82, dayVis * 0.55)) + "," + Math.round(lerp(curPal.mtnNear[2] + 18, 76, dayVis * 0.55)) + ",1)";
        const wallShade = mirror
          ? rgb(curPal.reedCol, 0.36)
          : "rgba(" + Math.round(lerp(curPal.mtnNear[0] + 10, 62, dayVis * 0.55)) + "," + Math.round(lerp(curPal.mtnNear[1] + 8, 54, dayVis * 0.55)) + "," + Math.round(lerp(curPal.mtnNear[2] + 10, 58, dayVis * 0.55)) + ",1)";
        const roofCol = mirror
          ? rgb(curPal.reedCol, 0.38)
          : "rgba(" + Math.round(lerp(curPal.reedCol[0] + 18, 68, dayVis * 0.45)) + "," + Math.round(lerp(curPal.reedCol[1] + 14, 46, dayVis * 0.45)) + "," + Math.round(lerp(curPal.reedCol[2] + 18, 56, dayVis * 0.45)) + ",1)";
        const woodCol = mirror
          ? rgb(curPal.reedCol, 0.36)
          : "rgba(" + Math.round(lerp(curPal.reedCol[0] + 22, 74, dayVis * 0.55)) + "," + Math.round(lerp(curPal.reedCol[1] + 14, 52, dayVis * 0.55)) + "," + Math.round(lerp(curPal.reedCol[2] + 10, 42, dayVis * 0.55)) + ",1)";

        // Pines behind cottage
        const pines = [[-74,-4,60,23],[-54,-5,78,29],[-33,-6,66,25],[38,-5,54,21],[53,-4,40,17]];
        ctx.fillStyle = shoreCol;
        for (const [px, py, ph, pw] of pines) {
          for (let tier = 0; tier < 3; tier++) {
            const topY = (py - ph + tier * (ph * 0.24)) * s;
            const botY = (py - ph * (0.48 - tier * 0.24)) * s;
            const halfW = pw * (0.34 + tier * 0.14) * s;
            ctx.beginPath();
            ctx.moveTo(px * s, topY);
            ctx.lineTo(px * s - halfW, botY);
            ctx.lineTo(px * s + halfW, botY);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillRect((px - 1.5) * s, (py - ph * 0.18) * s, 3.0 * s, ph * 0.2 * s);
        }

        // Grassy promontory bank
        ctx.fillStyle = shoreCol;
        ctx.beginPath();
        ctx.moveTo(-100 * s, 3 * s);
        ctx.quadraticCurveTo(-52 * s, -12 * s, 8 * s, -8 * s);
        ctx.quadraticCurveTo(54 * s, -6 * s, 84 * s, 3 * s);
        ctx.closePath();
        ctx.fill();

        // Warm cottage halo
        if (!mirror && lamp > 0.15) {
          const glow = ctx.createRadialGradient(-4 * s, -22 * s, 4 * s, -4 * s, -22 * s, 70 * s);
          glow.addColorStop(0, "rgba(255,198,112," + (0.25 * lamp) + ")");
          glow.addColorStop(0.5, "rgba(255,168,86," + (0.09 * lamp) + ")");
          glow.addColorStop(1, "rgba(255,168,86,0)");
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(-4 * s, -22 * s, 70 * s, 0, Math.PI * 2);
          ctx.fill();
        }

        // Cottage walls & veranda
        ctx.fillStyle = wallCol;
        ctx.fillRect(-38 * s, -36 * s, 58 * s, 30 * s);
        ctx.fillStyle = wallShade;
        ctx.fillRect(-38 * s, -36 * s, 14 * s, 30 * s);
        ctx.fillRect(20 * s, -24 * s, 20 * s, 18 * s);
        ctx.fillStyle = woodCol;
        ctx.fillRect(38 * s, -24 * s, 2.2 * s, 18 * s);

        // Chimney & pitched roof
        ctx.fillStyle = roofCol;
        ctx.fillRect(-26 * s, -54 * s, 6.5 * s, 16 * s);
        ctx.beginPath();
        ctx.moveTo(-45 * s, -34 * s);
        ctx.lineTo(-9 * s, -56 * s);
        ctx.lineTo(27 * s, -34 * s);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(18 * s, -28 * s);
        ctx.lineTo(44 * s, -21 * s);
        ctx.lineTo(44 * s, -24 * s);
        ctx.lineTo(18 * s, -31 * s);
        ctx.closePath();
        ctx.fill();

        if (!mirror) {
          ctx.strokeStyle = rgb(curPal.moonHalo, 0.36);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(-9 * s, -55.6 * s);
          ctx.lineTo(26.5 * s, -34.2 * s);
          ctx.stroke();
        }

        ctx.fillStyle = woodCol;
        ctx.fillRect(22 * s, -21 * s, 8 * s, 15 * s);
        ctx.fillStyle = wallCol;
        ctx.fillRect(-27.2 * s, -55.2 * s, 8.9 * s, 1.8 * s);

        // Warm glowing shoji-style windows + porch lantern
        const winAlpha = mirror ? 0.55 * lamp : Math.min(1, 0.86 + 0.14 * lamp);
        const winGrad = ctx.createLinearGradient(0, -28 * s, 0, -17 * s);
        winGrad.addColorStop(0, "rgba(255,238,186," + winAlpha + ")");
        winGrad.addColorStop(0.55, "rgba(255,206,122," + winAlpha + ")");
        winGrad.addColorStop(1, "rgba(242,164,88," + winAlpha + ")");
        ctx.fillStyle = winGrad;
        ctx.fillRect(-12 * s, -45 * s, 6 * s, 5.5 * s);
        ctx.fillRect(-28 * s, -27 * s, 11 * s, 10 * s);
        ctx.fillRect(-8 * s, -27 * s, 16 * s, 10 * s);

        if (!mirror && lamp > 0.15) {
          const cone = ctx.createRadialGradient(34 * s, -20 * s, 1 * s, 34 * s, -12 * s, 16 * s);
          cone.addColorStop(0, "rgba(255,230,162," + (0.42 * lamp) + ")");
          cone.addColorStop(1, "rgba(255,198,112,0)");
          ctx.fillStyle = cone;
          ctx.beginPath();
          ctx.arc(34 * s, -16 * s, 16 * s, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = "rgba(255,238,184," + winAlpha + ")";
        ctx.beginPath();
        ctx.arc(34 * s, -20 * s, 1.8 * s, 0, Math.PI * 2);
        ctx.fill();

        if (!mirror) {
          ctx.strokeStyle = roofCol;
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.moveTo(-22.5 * s, -27 * s); ctx.lineTo(-22.5 * s, -17 * s);
          ctx.moveTo(-28 * s, -22 * s); ctx.lineTo(-17 * s, -22 * s);
          ctx.moveTo(0, -27 * s); ctx.lineTo(0, -17 * s);
          ctx.moveTo(-8 * s, -22 * s); ctx.lineTo(8 * s, -22 * s);
          ctx.stroke();

          // Chimney smoke wisps
          for (let i = 0; i < 4; i++) {
            const prog = reducedMotion ? (i * 0.24) : ((time * 0.15 + i * 0.25) % 1);
            const sx = (-22.5 + prog * 24 + Math.sin(prog * 5 + i) * 3.8) * s;
            const sy = (-56 - prog * 34) * s;
            const sr = (2.6 + prog * 7.2) * s;
            ctx.fillStyle = rgb(curPal.cloudLit, Math.sin(prog * Math.PI) * 0.16);
            ctx.beginPath();
            ctx.arc(sx, sy, sr, 0, Math.PI * 2);
            ctx.fill();
          }

          if (lamp > 0.15) {
            const spill = ctx.createRadialGradient(22 * s, -6 * s, 3 * s, 22 * s, -6 * s, 50 * s);
            spill.addColorStop(0, "rgba(255,204,124," + (0.28 * lamp) + ")");
            spill.addColorStop(0.55, "rgba(255,184,102," + (0.11 * lamp) + ")");
            spill.addColorStop(1, "rgba(255,184,102,0)");
            ctx.fillStyle = spill;
            ctx.beginPath();
            ctx.ellipse(22 * s, -5 * s, 50 * s, 10 * s, 0, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Wooden pier
        ctx.fillStyle = woodCol;
        ctx.fillRect(46 * s, -5.5 * s, 52 * s, 2.7 * s);
        ctx.fillRect(54 * s, -3 * s, 2.1 * s, 6.4 * s);
        ctx.fillRect(73 * s, -3 * s, 2.1 * s, 6.4 * s);
        ctx.fillRect(92 * s, -3 * s, 2.1 * s, 6.4 * s);
        ctx.fillRect(95.5 * s, -8.6 * s, 1.9 * s, 3.8 * s);

        if (!mirror) {
          const pierHi = ctx.createLinearGradient(46 * s, -5.5 * s, 98 * s, -5.5 * s);
          pierHi.addColorStop(0, "rgba(255,212,138," + (0.40 * lamp) + ")");
          pierHi.addColorStop(0.55, rgb(curPal.moonHalo, 0.28));
          pierHi.addColorStop(1, rgb(curPal.moonHalo, 0.36));
          ctx.strokeStyle = pierHi;
          ctx.lineWidth = 1.0 * s;
          ctx.beginPath();
          ctx.moveTo(46 * s, -5.5 * s);
          ctx.lineTo(98 * s, -5.5 * s);
          ctx.stroke();
        }

        // Moored wooden skiff gently bobbing beside pier
        const boatBob = reducedMotion ? 0 : Math.sin(time * 1.4) * 1.05;
        const boatTilt = reducedMotion ? 0 : Math.cos(time * 1.05) * 0.028;
        const bowX = 106 * s;
        const bowY = (-2.1 + boatBob) * s;

        if (!mirror) {
          ctx.strokeStyle = rgb(curPal.moonHalo, 0.36);
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(96.5 * s, -7.0 * s);
          ctx.quadraticCurveTo(101.2 * s, (-2.0 + boatBob * 0.5) * s, bowX, bowY);
          ctx.stroke();
        }

        ctx.save();
        ctx.translate(119 * s, (0.6 + boatBob) * s);
        ctx.rotate(boatTilt);
        ctx.fillStyle = woodCol;
        ctx.beginPath();
        ctx.moveTo(-13.5 * s, -3.3 * s);
        ctx.lineTo(13.5 * s, -3.3 * s);
        ctx.quadraticCurveTo(10 * s, 2.2 * s, 0, 2.4 * s);
        ctx.quadraticCurveTo(-10 * s, 2.2 * s, -13.5 * s, -3.3 * s);
        ctx.closePath();
        ctx.fill();
        if (!mirror) {
          ctx.strokeStyle = rgb(curPal.moonHalo, 0.30);
          ctx.lineWidth = 0.85;
          ctx.beginPath();
          ctx.moveTo(-13 * s, -3.2 * s);
          ctx.lineTo(13 * s, -3.2 * s);
          ctx.stroke();
        }
        ctx.restore();

        // Peaceful lakeside figures (Dawn & Dusk only; cozy indoors at Night)
        if (peopleVis > 0.02) {
          ctx.save();
          ctx.globalAlpha = peopleVis * (mirror ? 0.42 : 0.96);
          ctx.lineCap = "round";
          ctx.lineJoin = "round";

          const skinCol = "#e6ba98";
          const hairCol = "#3b2822";
          const hatStraw = "#dec084";
          const hatBand = "#b85a4a";
          const anglerJacket = "#578296";
          const anglerPants = "#3c3436";
          const bambooRod = "#d4b37a";

          const sway = reducedMotion ? 0 : Math.sin(time * 1.1) * 0.5;
          const tugCycle = reducedMotion ? 0 : (time % 7.5);
          const rodLift = tugCycle < 0.9 ? Math.sin((tugCycle / 0.9) * Math.PI) * 3.2 : 0;
          const ax = 94.5 * s, ay = -5.5 * s;

          ctx.strokeStyle = anglerPants;
          ctx.lineWidth = 1.6 * s;
          ctx.beginPath();
          ctx.moveTo(ax + 0.8 * s, ay - 0.3 * s); ctx.lineTo(ax + 2.7 * s, ay + 0.6 * s); ctx.lineTo(ax + 3.2 * s, ay + 4.1 * s);
          ctx.moveTo(ax - 0.2 * s, ay - 0.2 * s); ctx.lineTo(ax + 1.5 * s, ay + 0.9 * s); ctx.lineTo(ax + 1.9 * s, ay + 4.4 * s);
          ctx.stroke();

          ctx.fillStyle = anglerJacket;
          ctx.beginPath();
          ctx.moveTo(ax - 2.0 * s, ay - 0.2 * s);
          ctx.quadraticCurveTo(ax - 2.4 * s, ay - 4.0 * s, ax - 0.8 * s, ay - 6.5 * s);
          ctx.lineTo(ax + 1.4 * s, ay - 6.2 * s);
          ctx.quadraticCurveTo(ax + 2.2 * s, ay - 3.2 * s, ax + 1.6 * s, ay - 0.2 * s);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = skinCol;
          ctx.beginPath(); ctx.arc(ax + 0.4 * s, ay - 8.0 * s, 1.7 * s, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = hatStraw;
          ctx.beginPath();
          ctx.moveTo(ax - 3.3 * s, ay - 8.9 * s);
          ctx.quadraticCurveTo(ax + 0.4 * s, ay - 9.9 * s, ax + 4.1 * s, ay - 8.7 * s);
          ctx.quadraticCurveTo(ax + 0.4 * s, ay - 8.1 * s, ax - 3.3 * s, ay - 8.9 * s);
          ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.arc(ax + 0.4 * s, ay - 9.1 * s, 1.8 * s, Math.PI, 0); ctx.fill();
          ctx.strokeStyle = hatBand; ctx.lineWidth = 0.7 * s;
          ctx.beginPath(); ctx.moveTo(ax - 1.3 * s, ay - 9.2 * s); ctx.lineTo(ax + 2.0 * s, ay - 9.1 * s); ctx.stroke();

          const handX = ax + 3.3 * s, handY = ay - 4.3 * s - rodLift * 0.16 * s;
          ctx.strokeStyle = anglerJacket; ctx.lineWidth = 1.3 * s;
          ctx.beginPath(); ctx.moveTo(ax + 0.8 * s, ay - 5.3 * s); ctx.lineTo(handX, handY); ctx.stroke();

          const tipX = ax + (21.5 - rodLift * 0.42) * s;
          const tipY = ay - (14.2 + rodLift * 1.05 - sway) * s;
          ctx.strokeStyle = bambooRod; ctx.lineWidth = 1.0 * s;
          ctx.beginPath();
          ctx.moveTo(handX - 1.0 * s, handY + 0.5 * s);
          ctx.quadraticCurveTo(ax + 12.5 * s, ay - (13.0 + rodLift * 0.6) * s, tipX, tipY);
          ctx.stroke();

          if (!mirror) {
            const floatX = tipX + 2.0 * s;
            const floatY = (2.8 + (reducedMotion ? 0 : Math.sin(time * 2.8) * 0.6) - rodLift * 0.4) * s;
            ctx.strokeStyle = rgb(curPal.glint, 0.48 * peopleVis);
            ctx.lineWidth = 0.72;
            ctx.beginPath();
            ctx.moveTo(tipX, tipY);
            ctx.quadraticCurveTo(tipX + 1.3 * s, (tipY + floatY) * 0.55, floatX, floatY);
            ctx.stroke();

            ctx.fillStyle = "rgba(255,198,134," + (0.88 * peopleVis) + ")";
            ctx.beginPath(); ctx.arc(floatX, floatY, 1.15 * s, 0, Math.PI * 2); ctx.fill();

            const bobProg = reducedMotion ? 0.35 : ((time * 0.45) % 1);
            const ringR = (2.2 + bobProg * 10.0) * s;
            ctx.strokeStyle = rgb(curPal.glint, (1 - bobProg) * 0.38 * peopleVis);
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.ellipse(floatX, floatY + 0.5 * s, ringR, ringR * 0.25, 0, 0, Math.PI * 2);
            ctx.stroke();
          }

          // Strolling lantern-bearer along veranda & pier
          const cycle = reducedMotion ? 0.25 : ((time * 0.072) % 1);
          let walkNorm = 0, isWalking = false, facing = 1;
          if (cycle < 0.34) { walkNorm = cycle / 0.34; isWalking = true; facing = 1; }
          else if (cycle < 0.56) { walkNorm = 1; isWalking = false; facing = 1; }
          else if (cycle < 0.90) { walkNorm = 1 - (cycle - 0.56) / 0.34; isWalking = true; facing = -1; }
          const wx = (32 + walkNorm * 44) * s, wy = -5.6 * s;
          const stride = isWalking ? Math.sin(time * 5.4) * 2.0 * s : 0;
          const bobWalk = isWalking ? Math.abs(Math.sin(time * 5.4)) * 0.5 * s : 0;
          const waveArm = !isWalking && walkNorm > 0.5 && !reducedMotion ? Math.sin(time * 2.0) * 1.0 * s : 0;

          ctx.strokeStyle = "#344663"; ctx.lineWidth = 1.5 * s;
          ctx.beginPath();
          ctx.moveTo(wx, wy - 5.1 * s - bobWalk); ctx.lineTo(wx + stride, wy + 0.1 * s);
          ctx.moveTo(wx, wy - 5.1 * s - bobWalk); ctx.lineTo(wx - stride, wy + 0.1 * s);
          ctx.stroke();

          ctx.fillStyle = "#c96b57";
          ctx.beginPath();
          ctx.moveTo(wx - 1.85 * s, wy - 4.9 * s - bobWalk);
          ctx.quadraticCurveTo(wx - 2.1 * s, wy - 8.5 * s - bobWalk, wx - 1.05 * s, wy - 10.3 * s - bobWalk);
          ctx.lineTo(wx + 1.15 * s, wy - 10.3 * s - bobWalk);
          ctx.quadraticCurveTo(wx + 2.1 * s, wy - 8.5 * s - bobWalk, wx + 1.85 * s, wy - 4.9 * s - bobWalk);
          ctx.closePath(); ctx.fill();

          ctx.fillStyle = "#f2e4ce";
          ctx.beginPath(); ctx.ellipse(wx, wy - 10.2 * s - bobWalk, 1.75 * s, 0.8 * s, 0, 0, Math.PI * 2); ctx.fill();

          ctx.fillStyle = skinCol;
          ctx.beginPath(); ctx.arc(wx + facing * 0.25 * s, wy - 12.1 * s - bobWalk, 1.7 * s, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = hairCol;
          ctx.beginPath(); ctx.arc(wx - facing * 0.2 * s, wy - 12.4 * s - bobWalk, 1.75 * s, Math.PI * 0.85, Math.PI * 2.15); ctx.fill();

          ctx.strokeStyle = "#c96b57"; ctx.lineWidth = 1.2 * s;
          const wHandX = wx + facing * (2.5 * s + (isWalking ? -stride * 0.55 : 0));
          const wHandY = wy - (6.9 * s + bobWalk + waveArm);
          ctx.beginPath(); ctx.moveTo(wx + facing * 0.5 * s, wy - 9.1 * s - bobWalk); ctx.lineTo(wHandX, wHandY); ctx.stroke();

          if (!mirror && !isWalking && walkNorm > 0.5) {
            const lx = wHandX + facing * 0.8 * s, ly = wHandY + 1.2 * s;
            const lg = ctx.createRadialGradient(lx, ly, 0.3 * s, lx, ly, 7.2 * s);
            lg.addColorStop(0, "rgba(255,224,150," + (0.68 * peopleVis) + ")");
            lg.addColorStop(1, "rgba(255,190,100,0)");
            ctx.fillStyle = lg;
            ctx.beginPath(); ctx.arc(lx, ly, 7.2 * s, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = "rgba(255,232,168," + (0.95 * peopleVis) + ")";
            ctx.beginPath(); ctx.arc(lx, ly, 1.0 * s, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
        }
        ctx.restore();

        // Warm golden window shimmer reflections aligned cleanly with hx!
        if (mirror && lamp > 0.15) {
          ctx.save();
          ctx.lineCap = "round";
          for (let i = 0; i < 9; i++) {
            const t = i / 8;
            const ry = horizonY + 8 + t * (56 * s);
            const sway = reducedMotion ? 0 : Math.sin(time * (1.4 + t) + i * 1.7) * (2.6 + t * 5.2);
            const rx = hx - 6 * s + sway;
            const halfW = (6 + t * 11.5) * s * (0.75 + 0.25 * Math.cos(time * 1.8 + i));
            const alpha = (1 - t * 0.72) * 0.44 * lamp;
            ctx.strokeStyle = "rgba(255,206,122," + (alpha * 0.72) + ")";
            ctx.lineWidth = (1.25 + t * 0.75) * s;
            ctx.beginPath();
            ctx.moveTo(rx - halfW * 0.72, ry);
            ctx.lineTo(rx + halfW * 0.72, ry);
            ctx.stroke();
          }
          ctx.restore();
        }
      }

      function drawShoreMist(horizonY, time, front) {
        const bands = front
          ? [{ x: 0.22, y: 4, rx: 0.32, ry: 18, speed: 0.0038, alpha: 0.13 }, { x: 0.72, y: 7, rx: 0.36, ry: 22, speed: -0.0030, alpha: 0.11 }]
          : [{ x: 0.45, y: -12, rx: 0.46, ry: 28, speed: 0.0024, alpha: 0.15 }];
        ctx.save();
        for (const b of bands) {
          const drift = reducedMotion ? 0 : time * b.speed;
          const cx = (((b.x + drift) % 1.4) + 1.4) % 1.4 - 0.2;
          const mx = cx * W + camX * (front ? 34 : 22);
          const my = horizonY + b.y;
          const rx = W * b.rx, ry = b.ry;
          ctx.save();
          ctx.translate(mx, my);
          ctx.scale(1, ry / Math.max(1, rx));
          const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
          g.addColorStop(0, rgb(curPal.horGlow, b.alpha));
          g.addColorStop(0.55, rgb(curPal.cloudLit, b.alpha * 0.40));
          g.addColorStop(1, rgb(curPal.cloudLit, 0));
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        }
        ctx.restore();
      }

      function drawLake(moon, horizonY, time, dt) {
        const lakeH = Math.max(1, H - horizonY);
        const lakeGrad = ctx.createLinearGradient(0, horizonY, 0, H);
        lakeGrad.addColorStop(0, rgb(curPal.lakeTop, 1));
        lakeGrad.addColorStop(0.28, rgb(curPal.mtnFar, 0.88));
        lakeGrad.addColorStop(1, rgb(curPal.lakeDeep, 1));
        ctx.fillStyle = lakeGrad;
        ctx.fillRect(0, horizonY, W, lakeH);

        const horRefl = ctx.createLinearGradient(0, horizonY, 0, horizonY + lakeH * 0.35);
        horRefl.addColorStop(0, rgb(curPal.horGlow, 0.34));
        horRefl.addColorStop(1, rgb(curPal.horGlow, 0));
        ctx.fillStyle = horRefl;
        ctx.fillRect(0, horizonY, W, lakeH * 0.35);

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, horizonY, W, lakeH);
        ctx.clip();

        // Subtle mirrored star pinpricks in calm dark water
        if (curPal.starAlpha > 0.35) {
          for (let i = 0; i < stars.length; i += 3) {
            const st = stars[i];
            const sx = st.x * W + camX * 4 + Math.sin(time * 1.4 + st.phase) * 2.2;
            const sy = horizonY + (1 - st.y / 0.56) * lakeH * 0.55;
            const a = curPal.starAlpha * 0.22;
            ctx.fillStyle = "rgba(224,238,255," + a + ")";
            ctx.fillRect(sx, sy, 2.2, 1.0);
          }
        }

        for (const c of clouds) drawCloud(c, moon, horizonY, time, true);
        drawMountainLayer(horizonY, 30, H * 0.085, 3.2, 6.4, 0.7, rgb(curPal.mtnMid, 0.28), true, 0);
        drawDistantVillage(horizonY, time, true);
        drawMountainLayer(horizonY, 46, H * 0.055, 4.1, 8.2, 2.3, rgb(curPal.mtnNear, 0.38), true, 0);
        drawLakesideHouse(horizonY, time, true);

        const reflMoonY = horizonY + (horizonY - moon.y) * 0.60;
        const colGrad = ctx.createRadialGradient(moon.x, reflMoonY, 6, moon.x, reflMoonY, moon.r * 3.4);
        colGrad.addColorStop(0, rgb(curPal.moonHalo, 0.34 + moonPulse * 0.12));
        colGrad.addColorStop(0.5, rgb(curPal.moonHalo, 0.11));
        colGrad.addColorStop(1, rgb(curPal.moonHalo, 0));
        ctx.fillStyle = colGrad;
        ctx.fillRect(0, horizonY, W, lakeH);

        ctx.lineCap = "round";
        for (const row of shimmerRows) {
          const y = horizonY + 8 + Math.pow(row.t, 1.35) * (lakeH - 14);
          const spread = (moon.r * 0.75) + row.t * (moon.r * 2.05);
          const sway = reducedMotion ? 0 : Math.sin(time * row.speed + row.phase) * (7.5 + row.t * 13);
          const cx = moon.x + row.offset * spread * 0.45 + sway;
          const halfW = (13 + row.t * 34) * row.len * (0.75 + 0.25 * Math.cos(time * 1.3 + row.phase));
          const alpha = (0.14 + 0.40 * (1 - row.t * 0.45)) * (0.65 + 0.35 * Math.sin(time * 1.9 + row.phase)) * (1 + moonPulse * 0.35);
          ctx.strokeStyle = rgb(curPal.glint, alpha * 0.72);
          ctx.lineWidth = 1.15 + row.t * 1.85;
          ctx.beginPath();
          ctx.moveTo(cx - halfW * 0.75, y);
          ctx.lineTo(cx + halfW * 0.75, y);
          ctx.stroke();
        }

        // Interactive water ripples
        for (let i = ripples.length - 1; i >= 0; i--) {
          const rp = ripples[i];
          rp.age += dt;
          if (rp.age >= rp.maxAge) { ripples.splice(i, 1); continue; }
          const prog = rp.age / rp.maxAge;
          const ease = 1 - Math.pow(1 - prog, 3);
          const depthFactor = Math.max(0.25, (rp.y - horizonY) / lakeH);
          const rx = (18 + ease * 112) * (0.55 + depthFactor * 0.8);
          const ry = rx * 0.22;
          ctx.strokeStyle = rgb(curPal.glint, (1 - prog) * 0.55);
          ctx.lineWidth = 1.55 * (1 - prog * 0.5);
          ctx.beginPath(); ctx.ellipse(rp.x, rp.y, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();

          if (prog > 0.14) {
            const p2 = (prog - 0.14) / 0.86;
            const e2 = 1 - Math.pow(1 - p2, 3);
            const rx2 = (12 + e2 * 76) * (0.55 + depthFactor * 0.8);
            ctx.strokeStyle = rgb(curPal.glint, (1 - p2) * 0.32);
            ctx.lineWidth = 1.05;
            ctx.beginPath(); ctx.ellipse(rp.x, rp.y, rx2, rx2 * 0.22, 0, 0, Math.PI * 2); ctx.stroke();
          }
        }

        const seamGrad = ctx.createLinearGradient(0, horizonY - 12, 0, horizonY + 18);
        seamGrad.addColorStop(0, rgb(curPal.horGlow, 0));
        seamGrad.addColorStop(0.5, rgb(curPal.horGlow, 0.22));
        seamGrad.addColorStop(1, rgb(curPal.horGlow, 0));
        ctx.fillStyle = seamGrad;
        ctx.fillRect(0, horizonY - 12, W, 30);
        ctx.restore();
      }

      function drawReedsAndAtmosphere(time, dt) {
        // Foreground corner banks (parallax +60px)
        ctx.fillStyle = rgb(curPal.reedCol, 0.96);
        ctx.beginPath();
        ctx.moveTo(-24, H + 10);
        ctx.quadraticCurveTo(W * 0.08 + camX * 60, H - 22, W * 0.22 + camX * 60, H + 10);
        ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.moveTo(W + 24, H + 10);
        ctx.quadraticCurveTo(W * 0.92 + camX * 60, H - 18, W * 0.80 + camX * 60, H + 10);
        ctx.closePath(); ctx.fill();

        // Smoothly interpolated petals
        if (curPal.petalAlpha > 0.03) {
          ctx.save();
          ctx.fillStyle = rgb(curPal.petalCol, 0.56 * curPal.petalAlpha);
          for (const p of petals) {
            if (!reducedMotion) {
              p.x += p.vx * dt;
              p.y += p.vy * dt;
              if (p.x > 1.06) p.x -= 1.12;
              if (p.y > 0.96) { p.y = -0.04; p.x = (p.x + 0.37) % 1; }
              p.rot += p.vrot * dt;
            }
            const px = p.x * W + Math.sin(time * 1.4 + p.phase) * 14 + camX * 36;
            const py = p.y * H;
            ctx.save();
            ctx.translate(px, py);
            ctx.rotate(p.rot);
            ctx.beginPath(); ctx.ellipse(0, 0, p.size, p.size * 0.5, 0, 0, Math.PI * 2); ctx.fill();
            ctx.restore();
          }
          ctx.restore();
        }

        // Swaying lakeside reeds (parallax +60px)
        ctx.strokeStyle = rgb(curPal.reedCol, 0.92);
        ctx.fillStyle = rgb(curPal.reedCol, 0.92);
        ctx.lineCap = "round";
        for (const r of reeds) {
          const bx = r.x * W + camX * 60;
          const by = H + 8;
          const h = r.height * H;
          const sway = reducedMotion ? 0 : Math.sin(time * 1.12 + r.phase) * 6.5;
          const tx = bx + r.lean + sway;
          const ty = by - h;
          ctx.lineWidth = r.thickness;
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.quadraticCurveTo(bx + (r.lean + sway) * 0.45, by - h * 0.55, tx, ty);
          ctx.stroke();
          if (r.hasPlume) {
            ctx.beginPath();
            ctx.ellipse(tx, ty + 4, 2.5, 8.2, (r.lean + sway) * 0.015, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Framerate-independent fireflies
        if (curPal.fireflyAlpha > 0.04) {
          for (const f of fireflies) {
            if (!reducedMotion) f.x = (f.x + f.vx * dt + 1) % 1;
            const fx = f.x * W + camX * 42;
            const fy = (f.baseY + (reducedMotion ? 0 : Math.sin(time * 0.85 + f.phase) * f.ampY)) * H;
            const glow = (0.35 + 0.65 * Math.sin(time * 2.0 + f.phase)) * curPal.fireflyAlpha;
            const rad = f.r * 5.0;
            ctx.save();
            ctx.globalAlpha = glow;
            ctx.drawImage(fireflySprite, fx - rad, fy - rad, rad * 2, rad * 2);
            ctx.restore();
          }
        }
      }

      let rafId = 0;
      let lastTs = 0;
      let elapsed = 0;

      function render(ts) {
        rafId = 0;
        if (document.hidden || currentTheme !== "shinkai" || document.body.classList.contains("fx-off")) return;
        if (window.__bgPauseUntil && ts < window.__bgPauseUntil) {
          lastTs = ts;
          rafId = requestAnimationFrame(render);
          return;
        }
        const isInteracting = dragging || ripples.length > 0 || moonPulse > 0.01 || Math.abs(targetCamX - camX) > 0.008;
        const minInterval = isInteracting ? 14 : 30;
        if (lastTs && (ts - lastTs) < minInterval) {
          rafId = requestAnimationFrame(render);
          return;
        }
        const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
        lastTs = ts;
        if (!reducedMotion) elapsed += dt;

        const tgt = PALETTES[targetMood];
        const k = Math.min(1, dt * 3.2);
        for (const key in tgt) {
          if (Array.isArray(tgt[key])) lerpArr(curPal[key], tgt[key], k);
          else if (typeof tgt[key] === "number") curPal[key] = lerp(curPal[key], tgt[key], k);
        }

        if (!dragging) {
          targetCamX *= Math.pow(0.46, dt);
          targetCamY *= Math.pow(0.46, dt);
        }
        camX += (targetCamX - camX) * Math.min(1, dt * 5.5);
        camY += (targetCamY - camY) * Math.min(1, dt * 5.5);
        moonPulse = Math.max(0, moonPulse - dt * 1.45);

        const horizonY = getHorizonY();
        const moon = getMoonPos(elapsed);

        const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
        skyGrad.addColorStop(0, rgb(curPal.skyTop, 1));
        skyGrad.addColorStop(0.55, rgb(curPal.skyMid, 1));
        skyGrad.addColorStop(1, rgb(curPal.skyLow, 1));
        ctx.fillStyle = skyGrad;
        ctx.fillRect(0, 0, W, horizonY + 2);

        const horGrad = ctx.createRadialGradient(moon.x, horizonY, 20, moon.x, horizonY, Math.max(W, H) * 0.65);
        horGrad.addColorStop(0, rgb(curPal.horGlow, 0.35));
        horGrad.addColorStop(0.5, rgb(curPal.horGlow, 0.11));
        horGrad.addColorStop(1, rgb(curPal.horGlow, 0));
        ctx.fillStyle = horGrad;
        ctx.fillRect(0, 0, W, horizonY + 2);

        drawMilkyWay(horizonY);
        drawStars(horizonY, elapsed);
        drawMeteor(dt, horizonY);
        drawCirrus(horizonY, elapsed);
        drawMoon(moon);

        for (const c of clouds) drawCloud(c, moon, horizonY, elapsed, false);
        drawBirds(horizonY, elapsed);

        drawMountainLayer(horizonY, 16, H * 0.12, 2.4, 5.1, 0.2, curPal.mtnFar, false, 0.15);
        drawMountainLayer(horizonY, 30, H * 0.085, 3.2, 6.4, 0.7, curPal.mtnMid, false, 0.20);
        drawDistantVillage(horizonY, elapsed, false);
        drawShoreMist(horizonY, elapsed, false);
        drawMountainLayer(horizonY, 46, H * 0.055, 4.1, 8.2, 2.3, curPal.mtnNear, false, 0.17);
        drawLakesideHouse(horizonY, elapsed, false);

        drawLake(moon, horizonY, elapsed, dt);
        drawShoreMist(horizonY, elapsed, true);
        drawReedsAndAtmosphere(elapsed, dt);

        rafId = requestAnimationFrame(render);
      }

      function syncShinkaiState(active) {
        if (active && !document.hidden && !document.body.classList.contains("fx-off")) {
          resize();
          if (!rafId) {
            lastTs = 0;
            rafId = requestAnimationFrame(render);
          }
        } else if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      }

      window.syncShinkaiTheme = syncShinkaiState;
      window.addEventListener("resize", () => { if (currentTheme === "shinkai") resize(); }, { passive: true });
      document.addEventListener("visibilitychange", () => syncShinkaiState(currentTheme === "shinkai"));

      resize();
      syncShinkaiState(currentTheme === "shinkai");
    })();

/* =========================================================================
   INIT THEME & BACKGROUND IDLE PRE-WARM (MDN WebGL2 Best Practice)
   ========================================================================= */
initStudyHubTheme();

/* Lazy-init WebGL2 themes on demand to prevent mobile GPU black-tile stalls */


/* =========================================================================
   CHỦ ĐỀ 7 — CR7 IMMORTAL FULL-BLEED AUTO-RESPONSIVE ENGINE (NGUYÊN BẢN · ANTI-FLICKER)
   ========================================================================= */
(function initCr7ThemeEngine() {
  if (window.__STUDYHUB_EMBED === true || /[?&]embed=1(?:&|$)/.test(window.location.search)) return;
  var stage = document.getElementById("cr7Stage");
  var canvas = document.getElementById("cr7ParticleCanvas");
  var sigCanvas = document.getElementById("cr7SigSparkleCanvas");
  var sigImg = document.getElementById("cr7SigImg");
  if (!stage || !canvas || !sigCanvas) return;

  var ctx = canvas.getContext("2d");
  var sigCtx = sigCanvas.getContext("2d");
  if (!ctx || !sigCtx) return;

  var elGlow = document.getElementById("cr7AmbientGlow");
  var elBg = document.getElementById("cr7LayerBg");
  var elRoar = document.getElementById("cr7LayerRoar");
  var elAura = document.getElementById("cr7LayerAura");
  var elHero = document.getElementById("cr7LayerHero");
  var elGoat = document.getElementById("cr7GoatTag");
  var elSig = document.getElementById("cr7LayerSig");
  var elSheenBand = document.getElementById("cr7SigSheenBand");
  var elInscr = document.getElementById("cr7LayerInscr");
  var elGlare = document.getElementById("cr7LayerGlare");

  var SIG_PATH = [[0.011, 0.964], [0.022, 0.964], [0.056, 0.911], [0.078, 0.884], [0.122, 0.839], [0.167, 0.795], [0.194, 0.768], [0.239, 0.732], [0.289, 0.714], [0.278, 0.679], [0.267, 0.571], [0.267, 0.473], [0.222, 0.536], [0.217, 0.634], [0.167, 0.607], [0.178, 0.571], [0.2, 0.536], [0.172, 0.429], [0.2, 0.393], [0.239, 0.339], [0.283, 0.295], [0.3, 0.277], [0.344, 0.241], [0.389, 0.205], [0.411, 0.214], [0.444, 0.179], [0.472, 0.161], [0.522, 0.152], [0.578, 0.161], [0.6, 0.214], [0.594, 0.25], [0.561, 0.321], [0.539, 0.357], [0.506, 0.42], [0.478, 0.464], [0.444, 0.455], [0.433, 0.5], [0.422, 0.571], [0.394, 0.58], [0.4, 0.679], [0.394, 0.75], [0.422, 0.75], [0.467, 0.714], [0.5, 0.643], [0.511, 0.607], [0.533, 0.536], [0.544, 0.464], [0.55, 0.438], [0.639, 0.438], [0.661, 0.357], [0.672, 0.321], [0.689, 0.286], [0.706, 0.205], [0.717, 0.179], [0.733, 0.143], [0.75, 0.062], [0.756, 0.071], [0.844, 0.089], [0.806, 0.179], [0.794, 0.214], [0.778, 0.286], [0.772, 0.321], [0.756, 0.429], [0.756, 0.464], [0.75, 0.536], [0.778, 0.5], [0.794, 0.446], [0.817, 0.393], [0.828, 0.357], [0.85, 0.286], [0.867, 0.25], [0.889, 0.179], [0.922, 0.107], [0.939, 0.071], [0.972, 0.018], [0.989, 0.179], [0.983, 0.25], [0.956, 0.321], [0.917, 0.321], [0.928, 0.25], [0.939, 0.214], [0.956, 0.17], [0.706, 0.429], [0.683, 0.5], [0.667, 0.536], [0.661, 0.571], [0.639, 0.625], [0.594, 0.643], [0.6, 0.607], [0.617, 0.527], [0.622, 0.5], [0.594, 0.679], [0.378, 0.607], [0.356, 0.643], [0.328, 0.67], [0.333, 0.714], [0.328, 0.759], [0.283, 0.804], [0.25, 0.786], [0.272, 0.75], [0.217, 0.83], [0.189, 0.866], [0.178, 0.893], [0.15, 0.929], [0.144, 0.714], [0.15, 0.67], [0.111, 0.607], [0.111, 0.571], [0.128, 0.518], [0.156, 0.464], [0.356, 0.741], [0.389, 0.786], [0.356, 0.536], [0.344, 0.5], [0.35, 0.455], [0.378, 0.438], [0.378, 0.357], [0.372, 0.295], [0.394, 0.259], [0.35, 0.339]];
  var MAX_PARALLAX = 22;
  var PARTICLE_COUNT = 42;
  var particles = [];
  var targetX = 0, targetY = 0, currentX = 0, currentY = 0;
  var isInteracting = false, lastInteractTime = 0;
  var rafId = 0, active = false;
  var lastW = 0, lastH = 0, lastSW = 0, lastSH = 0;

  function getDpr() {
    var raw = window.devicePixelRatio || 1;
    var cap = (window.innerWidth <= 768) ? 1.25 : 2;
    return Math.min(raw, cap);
  }

  function resizeCr7Canvases() {
    var dpr = getDpr();
    var rect = canvas.getBoundingClientRect();
    var cssW = Math.max(1, Math.round(rect.width || window.innerWidth));
    var cssH = Math.max(1, Math.round(rect.height || window.innerHeight));
    var w = Math.max(1, Math.floor(cssW * dpr));
    var h = Math.max(1, Math.floor(cssH * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      lastW = cssW;
      lastH = cssH;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var sRect = sigCanvas.getBoundingClientRect();
    var sCssW = Math.round(sRect.width || 0);
    var sCssH = Math.round(sRect.height || 0);
    if (sCssW > 0 && sCssH > 0) {
      var sw = Math.max(1, Math.floor(sCssW * dpr));
      var sh = Math.max(1, Math.floor(sCssH * dpr));
      if (sigCanvas.width !== sw || sigCanvas.height !== sh) {
        sigCanvas.width = sw;
        sigCanvas.height = sh;
        lastSW = sCssW;
        lastSH = sCssH;
      }
      sigCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function initParticles() {
    particles.length = 0;
    var w = canvas.clientWidth || window.innerWidth || 400;
    var h = canvas.clientHeight || window.innerHeight || 700;
    for (var i = 0; i < PARTICLE_COUNT; i++) {
      var isBokeh = i < 10;
      particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: isBokeh ? (3.0 + Math.random() * 4.0) : (0.7 + Math.random() * 1.6),
        depth: isBokeh ? (0.25 + Math.random() * 0.35) : (0.55 + Math.random() * 0.9),
        vx: (Math.random() - 0.5) * 0.14,
        vy: isBokeh ? (-0.07 - Math.random() * 0.12) : (-0.14 - Math.random() * 0.25),
        alpha: isBokeh ? (0.08 + Math.random() * 0.14) : (0.22 + Math.random() * 0.6),
        phase: Math.random() * Math.PI * 2,
        isBokeh: isBokeh
      });
    }
  }

  function updatePointer(clientX, clientY) {
    if (!active) return;
    var w = window.innerWidth || 1;
    var h = window.innerHeight || 1;
    targetX = Math.max(-1, Math.min(1, ((clientX / w) - 0.5) * 2));
    targetY = Math.max(-1, Math.min(1, ((clientY / h) - 0.5) * 2));
    isInteracting = true;
    lastInteractTime = performance.now();
  }

  window.addEventListener("pointermove", function(e) {
    if (!active) return;
    if (e.pointerType === "mouse" || e.buttons > 0 || e.pressure > 0) {
      updatePointer(e.clientX, e.clientY);
    }
  }, { passive: true });
  window.addEventListener("pointerleave", function() { isInteracting = false; }, { passive: true });
  window.addEventListener("touchmove", function(e) {
    if (!active || !e.touches || !e.touches.length) return;
    updatePointer(e.touches[0].clientX, e.touches[0].clientY);
  }, { passive: true });
  window.addEventListener("touchend", function() { isInteracting = false; }, { passive: true });
  window.addEventListener("resize", function() {
    if (!active) return;
    resizeCr7Canvases();
  }, { passive: true });
  window.addEventListener("orientationchange", function() {
    if (!active) return;
    setTimeout(resizeCr7Canvases, 140);
  });
  if (sigImg) {
    sigImg.addEventListener("load", function() {
      if (active) resizeCr7Canvases();
    });
  }

  function applyTransforms(px, py) {
    if (elBg) elBg.style.transform = "translate3d(" + (-px * 0.35).toFixed(2) + "px," + (-py * 0.35).toFixed(2) + "px,0)";
    if (elRoar) elRoar.style.transform = "translate3d(" + (-px * 0.16).toFixed(2) + "px," + (-py * 0.16).toFixed(2) + "px,0)";
    if (elAura) elAura.style.transform = "translate3d(calc(-50% + " + (px * 0.1).toFixed(2) + "px)," + (py * 0.1).toFixed(2) + "px,0)";
    if (elHero) elHero.style.transform = "translate3d(" + (px * 0.38).toFixed(2) + "px," + (py * 0.38).toFixed(2) + "px,0)";
    if (elGoat) elGoat.style.transform = "translate3d(" + (px * 0.22).toFixed(2) + "px," + (py * 0.22).toFixed(2) + "px,0)";
    if (elSig) elSig.style.transform = "translate3d(calc(-50% + " + (px * 0.72).toFixed(2) + "px)," + (py * 0.72).toFixed(2) + "px,0)";
    if (elInscr) elInscr.style.transform = "translate3d(" + (px * 0.45).toFixed(2) + "px," + (py * 0.45).toFixed(2) + "px,0)";
    if (elSheenBand) elSheenBand.style.transform = "translate3d(" + (currentX * 36).toFixed(2) + "%,0,0)";
  }

  function tick(now) {
    if (!active || document.hidden || document.body.classList.contains("fx-off") || window.__STUDYHUB_MUSIC_OPEN === true) {
      rafId = 0;
      return;
    }
    var t = now * 0.001;
    if (!isInteracting && (now - lastInteractTime > 1800)) {
      targetX = Math.sin(t * 0.6) * 0.32;
      targetY = Math.cos(t * 0.45) * 0.22;
    }

    currentX += (targetX - currentX) * 0.09;
    currentY += (targetY - currentY) * 0.09;

    applyTransforms(currentX * MAX_PARALLAX, currentY * MAX_PARALLAX);

    var w = canvas.clientWidth || lastW || window.innerWidth;
    var h = canvas.clientHeight || lastH || window.innerHeight;
    if (Math.abs(w - lastW) > 2 || Math.abs(h - lastH) > 2) {
      resizeCr7Canvases();
    }
    ctx.clearRect(0, 0, w, h);

    for (var i = 0; i < particles.length; i++) {
      var p = particles[i];
      p.x += p.vx + currentX * 0.32 * p.depth;
      p.y += p.vy + currentY * 0.16 * p.depth;
      if (p.y < -16) { p.y = h + 16; p.x = Math.random() * w; }
      if (p.x < -16) p.x = w + 16;
      if (p.x > w + 16) p.x = -16;

      var twinkle = 0.65 + 0.35 * Math.sin(t * 2.2 + p.phase);
      var a = p.alpha * twinkle;
      var radius = p.r * (p.isBokeh ? 2.2 : 2.5);
      var grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
      if (p.isBokeh) {
        grad.addColorStop(0, "rgba(255, 224, 152, " + a.toFixed(3) + ")");
        grad.addColorStop(0.55, "rgba(218, 178, 92, " + (a * 0.48).toFixed(3) + ")");
        grad.addColorStop(1, "rgba(218, 178, 92, 0)");
      } else {
        grad.addColorStop(0, "rgba(255, 244, 198, " + a.toFixed(3) + ")");
        grad.addColorStop(0.5, "rgba(224, 162, 68, " + (a * 0.48).toFixed(3) + ")");
        grad.addColorStop(1, "rgba(224, 162, 68, 0)");
      }
      ctx.beginPath();
      ctx.fillStyle = grad;
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    var sw = sigCanvas.clientWidth;
    var sh = sigCanvas.clientHeight;
    if (sw > 0 && sh > 0 && (Math.abs(sw - lastSW) > 2 || Math.abs(sh - lastSH) > 2)) {
      resizeCr7Canvases();
    }
    if (sw > 0 && sh > 0) {
      sigCtx.clearRect(0, 0, sw, sh);
      if (sigImg && sigImg.complete && sigImg.naturalWidth > 0 && SIG_PATH.length > 0) {
        var nPts = SIG_PATH.length;
        var headPos = (t * 28) % nPts;
        sigCtx.save();
        sigCtx.globalCompositeOperation = "source-over";
        sigCtx.drawImage(sigImg, 0, 0, sw, sh);
        sigCtx.globalCompositeOperation = "source-in";
        sigCtx.fillStyle = "rgba(0, 0, 0, 1)";
        sigCtx.fillRect(0, 0, sw, sh);

        var pulses = [
          { head: headPos, tailLen: 26, peak: 1.0 },
          { head: (headPos + nPts * 0.52) % nPts, tailLen: 18, peak: 0.62 }
        ];
        sigCtx.globalCompositeOperation = "source-atop";
        for (var pIdx = 0; pIdx < pulses.length; pIdx++) {
          var pulse = pulses[pIdx];
          for (var k = pulse.tailLen; k >= 0; k--) {
            var idx = Math.floor((pulse.head - k + nPts) % nPts);
            var pt = SIG_PATH[idx];
            var cx = pt[0] * sw;
            var cy = pt[1] * sh;
            var u = 1 - (k / pulse.tailLen);
            var intensity = Math.pow(u, 2.2) * pulse.peak;
            var rad = (10 + u * 24) * (sw / 280);
            var g = sigCtx.createRadialGradient(cx, cy, 0, cx, cy, rad);
            if (u > 0.72) {
              g.addColorStop(0, "rgba(255, 255, 250, " + Math.min(1, intensity * 1.15).toFixed(3) + ")");
              g.addColorStop(0.32, "rgba(255, 236, 160, " + (intensity * 0.85).toFixed(3) + ")");
              g.addColorStop(0.7, "rgba(232, 168, 56, " + (intensity * 0.35).toFixed(3) + ")");
              g.addColorStop(1, "rgba(232, 168, 56, 0)");
            } else {
              g.addColorStop(0, "rgba(255, 224, 128, " + (intensity * 0.78).toFixed(3) + ")");
              g.addColorStop(0.55, "rgba(218, 148, 42, " + (intensity * 0.32).toFixed(3) + ")");
              g.addColorStop(1, "rgba(218, 148, 42, 0)");
            }
            sigCtx.fillStyle = g;
            sigCtx.beginPath();
            sigCtx.arc(cx, cy, rad, 0, Math.PI * 2);
            sigCtx.fill();
          }
        }
        sigCtx.restore();
      }
    }

    rafId = requestAnimationFrame(tick);
  }

  window.syncCr7Theme = function(shouldRun) {
    active = !!shouldRun && !document.hidden && !document.body.classList.contains("fx-off") && window.__STUDYHUB_MUSIC_OPEN !== true;
    if (active) {
      resizeCr7Canvases();
      if (!particles.length) initParticles();
      if (!rafId) rafId = requestAnimationFrame(tick);
    } else if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  document.addEventListener("visibilitychange", function() {
    if (typeof window.syncCr7Theme === "function") {
      window.syncCr7Theme(!document.hidden && window.currentTheme === "cr7");
    }
  });

  if (window.currentTheme === "cr7") {
    window.syncCr7Theme(true);
  }
})();

/* =========================================================================
   STUDY HUB — FULLSCREEN MODE (DESKTOP & MOBILE · NATIVE + iOS FALLBACK)
   ========================================================================= */
(function initStudyHubFullscreen() {
  var pseudoActive = false;

  function getNativeFsEl() {
    return document.fullscreenElement
      || document.webkitFullscreenElement
      || document.mozFullScreenElement
      || document.msFullscreenElement
      || null;
  }

  function isFullscreenActive() {
    return !!getNativeFsEl() || pseudoActive;
  }

  function syncFsUI() {
    var active = isFullscreenActive();
    document.documentElement.classList.toggle("is-fullscreen-active", active);
    document.documentElement.classList.toggle("is-pseudo-fullscreen", pseudoActive && !getNativeFsEl());
    var btns = document.querySelectorAll("[data-fs-trigger]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].setAttribute("aria-pressed", active ? "true" : "false");
      var label = active ? "Thoát toàn màn hình" : "Toàn màn hình";
      btns[i].setAttribute("title", label);
      btns[i].setAttribute("aria-label", label);
    }
    window.dispatchEvent(new Event("resize"));
  }

  function notifyFs(msg) {
    if (typeof window.showToast === "function") {
      window.showToast(msg);
      return;
    }
    var toast = document.getElementById("comboToast");
    if (!toast) return;
    toast.textContent = msg;
    toast.classList.add("show");
    clearTimeout(window.__fsToastTimer);
    window.__fsToastTimer = setTimeout(function() {
      toast.classList.remove("show");
    }, 2600);
  }

  function enterPseudoFs(showHint) {
    pseudoActive = true;
    try { window.scrollTo(0, 1); } catch (e) {}
    syncFsUI();
    if (showHint) {
      var isIOS = /iP(hone|ad|od)/.test(navigator.userAgent)
        || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      notifyFs(isIOS
        ? "Đã mở rộng toàn màn hình (iPhone: Chia sẻ → Thêm vào MH chính để ẩn thanh địa chỉ)"
        : "Đã bật chế độ toàn màn hình");
    }
  }

  function toggleFullscreen() {
    if (window.__STUDYHUB_EMBED === true || /[?&]embed=1(?:&|$)/.test(window.location.search)) {
      try { window.parent.postMessage({ type: "studyhub:toggle-fullscreen" }, "*"); } catch (e) {}
      return;
    }

    if (getNativeFsEl()) {
      var exitFn = document.exitFullscreen
        || document.webkitExitFullscreen
        || document.mozCancelFullScreen
        || document.msExitFullscreen;
      if (exitFn) {
        try {
          var res = exitFn.call(document);
          if (res && typeof res.catch === "function") {
            res.catch(function() { pseudoActive = false; syncFsUI(); });
          }
        } catch (e) {
          pseudoActive = false;
          syncFsUI();
        }
      }
      pseudoActive = false;
      syncFsUI();
      return;
    }

    if (pseudoActive) {
      pseudoActive = false;
      syncFsUI();
      notifyFs("Đã thoát chế độ toàn màn hình");
      return;
    }

    var root = document.documentElement;
    var reqFn = root.requestFullscreen
      || root.webkitRequestFullscreen
      || root.mozRequestFullScreen
      || root.msRequestFullscreen;

    if (reqFn) {
      try {
        var p = reqFn.call(root, { navigationUI: "hide" });
        if (p && typeof p.then === "function") {
          p.then(function() {
            pseudoActive = false;
            syncFsUI();
          }).catch(function() {
            enterPseudoFs(true);
          });
        } else {
          syncFsUI();
        }
      } catch (e) {
        try {
          var p2 = reqFn.call(root);
          if (p2 && typeof p2.catch === "function") {
            p2.catch(function() { enterPseudoFs(true); });
          }
        } catch (e2) {
          enterPseudoFs(true);
        }
      }
    } else {
      enterPseudoFs(true);
    }
  }

  document.addEventListener("click", function(e) {
    var btn = e.target.closest("[data-fs-trigger]");
    if (!btn) return;
    e.preventDefault();
    toggleFullscreen();
  });

  document.addEventListener("fullscreenchange", syncFsUI);
  document.addEventListener("webkitfullscreenchange", syncFsUI);
  document.addEventListener("mozfullscreenchange", syncFsUI);
  document.addEventListener("MSFullscreenChange", syncFsUI);

  document.addEventListener("keydown", function(e) {
    if (e.key === "Escape" && pseudoActive && !getNativeFsEl()) {
      pseudoActive = false;
      syncFsUI();
      return;
    }
    if ((e.key === "f" || e.key === "F") && !e.ctrlKey && !e.metaKey && !e.altKey) {
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select" || (e.target && e.target.isContentEditable)) return;
      toggleFullscreen();
    }
  });

  window.addEventListener("message", function(e) {
    if (e && e.data && e.data.type === "studyhub:toggle-fullscreen") {
      toggleFullscreen();
    }
  });

  window.toggleStudyHubFullscreen = toggleFullscreen;
  syncFsUI();
})();
