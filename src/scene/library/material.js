// One material for the whole library. Soft light, shadows and colour bounce come
// from the baked map; this adds what a surface does close up: grain, weave, pores,
// foil, and the window reflected in anything glossy. It only runs while the room
// is captured (see Effects.jsx), so it can afford to be thorough.

import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, ShaderMaterial, SRGBColorSpace, Texture } from "three";
import { ALBEDO, LIGHTMAP_WHITE, SURFACE } from "./geometry";
import { AMBIENT, AREA_LIGHTS, SUN } from "./lights";

const float = (x) => (Number.isInteger(x) ? `${x}.0` : String(x));
const vec = (v) => `vec${v.length}(${v.map(float).join(", ")})`;

const VERTEX = /* glsl */ `
  attribute vec2 aArt;
  attribute vec2 aLight;
  attribute vec3 aLocal;
  attribute vec3 aTint;
  attribute vec2 aSurface;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vArt;
  varying vec2 vLight;
  varying vec3 vLocal;
  varying vec3 vTint;
  varying vec2 vSurface;
  void main() {
    vWorld = position;
    vNormal = normal;
    vArt = vec2(aArt.x, 1.0 - aArt.y);
    vLight = aLight;
    vLocal = aLocal;
    vTint = aTint;
    vSurface = aSurface;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  #define IS(id) (abs(vSurface.x - id) < 0.5)
  const vec3 SUN = ${vec(SUN.direction)};
  const vec3 SUN_RIGHT = ${vec(SUN.right)};
  const vec3 SUN_UP = ${vec(SUN.up)};
  const vec3 SUN_COLOUR = ${vec(SUN.colour)};

  uniform sampler2D uLight;
  uniform sampler2D uArt;
  varying vec3 vWorld;
  varying vec3 vNormal;
  varying vec2 vArt;
  varying vec2 vLight;
  varying vec3 vLocal;
  varying vec3 vTint;
  varying vec2 vSurface;

  float hash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  // The size of a pixel on this surface. Detail finer than that would shimmer, so
  // it fades to its average instead: 1 = draw a pattern of 'fine' cycles per unit.
  float pixel;
  float seen(float fine) {
    return 1.0 - smoothstep(0.12, 0.4, fine * pixel);
  }
  float fbm(vec2 p, float fine) {
    float sum = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) {
      sum += a * mix(0.5, noise(p), seen(fine));
      p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3;
      a *= 0.5;
      fine *= 2.0;
    }
    return sum;
  }

  float pane(vec2 q, vec2 count, vec2 bar, float soft) {
    vec2 a = abs(q);
    vec2 edge = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, a);
    vec2 c = abs(fract((q * 0.5 + 0.5) * count) - 0.5);
    vec2 cell = 1.0 - smoothstep(0.5 - bar - soft, 0.5 - bar + soft, c) * step(soft, 0.4);
    return edge.x * edge.y * cell.x * cell.y;
  }
  float inSun(vec3 p, float soft) {
    vec3 q = p - ${vec(SUN.centre)};
    return pane(vec2(dot(q, SUN_RIGHT), dot(q, SUN_UP)) / ${vec(SUN.half)}, ${vec(SUN.panes)}, ${vec(SUN.panes.map((n, i) => (SUN.bar * n) / (4 * SUN.half[i])))}, soft);
  }

  // a glossy reflection of one rectangle of light, blurrier the rougher the surface
  vec3 mirror(vec3 p, vec3 r, float rough, vec3 at, vec3 n, vec3 u, vec3 v, vec3 colour, vec2 panes) {
    float down = -dot(r, n);
    if (down < 0.01) return vec3(0.0);
    float t = dot(p - at, n) / down;
    if (t < 0.0) return vec3(0.0);
    vec3 q = p + r * t - at;
    vec2 size = vec2(length(u), length(v));
    vec2 st = vec2(dot(q, u) / (size.x * size.x), dot(q, v) / (size.y * size.y));
    vec2 blur = vec2(rough * rough * t * 1.5) / size;
    vec2 a = (1.0 - smoothstep(1.0 - min(blur, 0.9), 1.0 + blur, abs(st))) / (1.0 + blur * 0.6);
    float bars = 1.0;
    if (panes.x > 1.0) {
      vec2 c = abs(fract((st * 0.5 + 0.5) * panes) - 0.5);
      vec2 b = smoothstep(0.46 - blur, 0.46 + blur, c) * (1.0 - smoothstep(0.1, 0.5, blur));
      bars = (1.0 - b.x) * (1.0 - b.y);
    }
    return colour * a.x * a.y * bars;
  }
  vec3 surroundings(vec3 r) {
    return mix(${vec(AMBIENT.below)}, ${vec(AMBIENT.above)}, r.y * 0.5 + 0.5) * (r.z > 0.0 ? 1.0 : 0.4);
  }

  void main() {
    vec3 dx = dFdx(vWorld), dy = dFdy(vWorld);
    pixel = max(length(dx), length(dy));
    vec3 n = normalize(vNormal);
    vec3 view = normalize(cameraPosition - vWorld);
    if (dot(n, view) < 0.0 && IS(${float(SURFACE.leaf)})) n = -n;
    vec3 light = texture2D(uLight, vLight).rgb * ${float(LIGHTMAP_WHITE)};
    float seed = vSurface.y;
    vec3 albedo = vTint;
    float rough = 0.8, metal = 0.0, height = 0.0, sheen = 0.0;

    if (IS(${float(SURFACE.wood)})) {
      vec2 q = vec2(vLocal.x * 0.42 + seed * 31.0, vLocal.y * 1.2 + vLocal.z + seed * 17.0);
      float warp = fbm(q * vec2(0.9, 1.7), 1.7);
      float rings = q.y * 5.5 + warp * 4.2;
      float late = pow(0.5 + 0.5 * sin(rings * 6.2831), 2.2);
      float streak = fbm(vec2(q.x * 3.0, q.y * 46.0), 46.0);
      float pore = smoothstep(0.66, 0.86, noise(vec2(q.x * 26.0, q.y * 330.0))) * seen(120.0);
      vec3 base = ${vec(ALBEDO[SURFACE.wood])};
      albedo *= base * mix(0.62, 1.42, warp) * mix(1.12, 0.66, late * 0.7) * mix(0.72, 1.24, streak);
      albedo = mix(albedo, albedo * vec3(1.1, 0.92, 0.82), late);
      albedo *= 1.0 - pore * 0.45;
      rough = 0.4 + streak * 0.16 + pore * 0.2;
      height = -pore * 0.0006 + streak * 0.0011;
    } else if (IS(${float(SURFACE.cloth)}) || IS(${float(SURFACE.leather)})) {
      bool hide = IS(${float(SURFACE.leather)});
      vec2 q = vLocal.xy + seed * 40.0;
      float mottle = fbm(q * (hide ? 7.0 : 3.0), hide ? 7.0 : 3.0);
      if (hide) {
        float grain = fbm(q * 62.0, 62.0);
        height = grain * 0.0042;
        albedo *= mix(0.5, 1.42, mottle) * mix(0.8, 1.12, grain);
        rough = 0.42 + grain * 0.2;
      } else {
        vec2 threads = q * 74.0;
        float weave = sin(threads.x * 6.2831) * sin(threads.y * 6.2831) * seen(74.0);
        float slub = mix(1.0, noise(q * vec2(9.0, 170.0)) + noise(q * vec2(170.0, 9.0)), seen(60.0));
        height = weave * 0.0009 + slub * 0.0007;
        albedo *= mix(0.78, 1.16, mottle) * (0.9 + 0.1 * slub) * (1.0 + 0.16 * weave);
        rough = 0.88;
        sheen = 0.35;
      }
      // handling rubs the colour off the head and tail first
      float worn = smoothstep(0.035, 0.0, vLocal.z - (fbm(q * 21.0, 21.0) - 0.42) * 0.09);
      albedo = mix(albedo, albedo * 1.35 + vec3(0.06, 0.045, 0.03), worn * 0.55);

      vec3 art = texture2D(uArt, vArt).rgb;
      float rub = smoothstep(0.2, 0.46, fbm(q * 37.0, 37.0) + 0.16);
      vec3 paper = hide ? (seed > 0.5 ? vec3(0.16, 0.022, 0.018) : vec3(0.018, 0.02, 0.022)) : vec3(0.66, 0.57, 0.41) * mix(0.8, 1.1, mottle);
      albedo = mix(albedo, paper, art.g);
      rough = mix(rough, hide ? 0.4 : 0.75, art.g);
      height += art.g * 0.002;
      albedo = mix(albedo, vec3(0.03, 0.025, 0.022), art.b * mix(0.75, 1.0, rub));
      float foil = art.r * rub;
      albedo = mix(albedo, vec3(0.92, 0.62, 0.26), foil);
      metal = foil;
      rough = mix(rough, 0.34, foil);
    } else if (IS(${float(SURFACE.paper)})) {
      vec2 q = vec2(vLocal.x * 210.0, vLocal.y * 2.0 + seed * 9.0);
      float leaves = mix(0.5, noise(q), seen(90.0)) * 0.6 + mix(0.5, noise(q * vec2(0.27, 1.0)), seen(28.0)) * 0.4;
      albedo *= mix(0.62, 1.1, leaves) * mix(0.86, 1.05, fbm(vec2(vLocal.x * 9.0, vLocal.y * 5.0), 9.0));
      height = leaves * 0.0016;
      rough = 0.95;
    } else if (IS(${float(SURFACE.brass)})) {
      metal = 1.0;
      rough = 0.2 + 0.12 * fbm(vLocal.xy * 9.0, 9.0);
      albedo *= mix(0.85, 1.05, fbm(vLocal.xy * 14.0, 14.0));
    } else if (IS(${float(SURFACE.glaze)})) {
      float flow = fbm(vLocal.xy * vec2(3.0, 6.0) + seed * 9.0, 6.0);
      float speck = smoothstep(0.76, 0.84, noise(vLocal.xy * 46.0 + seed * 50.0));
      albedo *= mix(0.72, 1.16, flow);
      albedo = mix(albedo, albedo * 0.35, speck * 0.8);
      rough = 0.24 + flow * 0.12;
      height = flow * 0.004;
    } else if (IS(${float(SURFACE.wall)})) {
      float trowel = fbm(vWorld.xy * vec2(1.6, 2.4), 2.4);
      height = trowel * 0.03 + fbm(vWorld.xy * 14.0, 14.0) * 0.004;
      albedo *= mix(0.75, 1.15, trowel);
      rough = 0.95;
    } else if (IS(${float(SURFACE.vinyl)})) {
      rough = 0.34;
    } else if (IS(${float(SURFACE.leaf)})) {
      float a = abs(vLocal.x);
      float rib = 1.0 - smoothstep(0.0, 0.07, a);
      float side = 1.0 - smoothstep(0.0, 0.22, abs(fract(vLocal.y * 6.5 - a * 1.1) - 0.5));
      albedo *= 1.0 + 0.7 * rib + 0.22 * side - 0.25 * fbm(vLocal.xy * 7.0 + seed * 20.0, 35.0);
      albedo *= mix(vec3(1.0), vec3(1.5, 1.2, 0.6), smoothstep(0.72, 1.0, a) * 0.4);
      height = -(rib * 0.004 + side * 0.0012);
      rough = 0.42;
      light *= 1.25; // sun through the leaf
    } else {
      albedo *= ${vec(ALBEDO[SURFACE.soil])} * mix(0.5, 1.8, fbm(vWorld.xz * 60.0, 60.0));
    }

    // relief: tilt the normal by the slope of the height just drawn
    vec3 r1 = cross(dy, n), r2 = cross(n, dx);
    float det = dot(dx, r1);
    vec3 slope = sign(det) * (dFdx(height) * r1 + dFdy(height) * r2);
    vec3 bent = normalize(abs(det) * n - slope + n * 1e-9);
    // the map knows how much light arrives, not from where: nearly all of it comes from the window
    float facing = dot(n, SUN);
    light *= clamp((max(dot(bent, SUN), 0.0) + 0.35) / (max(facing, 0.0) + 0.35), 0.45, 1.7);

    float level = dot(light, vec3(0.2126, 0.7152, 0.0722));
    float open = smoothstep(0.0, 0.32, level); // tucked-away corners reflect nothing
    float lit = clamp((light.r / max(SUN_COLOUR.r * max(facing, 0.05), 0.01) - 0.18) * 1.6, 0.0, 1.0) * inSun(vWorld, 0.04);

    vec3 r = reflect(-view, bent);
    float grazing = pow(1.0 - clamp(dot(bent, view), 0.0, 1.0), 5.0);
    vec3 f0 = mix(vec3(0.04), albedo, metal);
    vec3 fresnel = f0 + (max(vec3(1.0 - rough), f0) - f0) * grazing;
    vec3 shine = surroundings(r) * 1.4 + light * (0.25 + metal * 0.35);
    ${AREA_LIGHTS.map((l, i) => `shine += mirror(vWorld, r, rough, ${vec(l.position)}, ${vec(l.normal)}, ${vec(l.u)}, ${vec(l.v)}, ${vec(l.colour)}, ${i ? "vec2(1.0)" : vec(SUN.panes)});`).join("\n    ")}
    // the sun itself, as a highlight
    vec3 h = normalize(SUN + view);
    float a2 = pow(max(rough, 0.12), 4.0);
    float nh = max(dot(bent, h), 0.0);
    float d = nh * nh * (a2 - 1.0) + 1.0;
    float glint = a2 / (3.14159 * d * d) * 0.25 / max(0.15, dot(h, view));

    vec3 colour = albedo * (1.0 - metal) * light;
    colour += fresnel * (shine * open + SUN_COLOUR * 3.14159 * min(glint, 6.0) * lit * max(facing, 0.0));
    colour += sheen * albedo * light * pow(1.0 - max(dot(n, view), 0.0), 3.0);

    // dust in the sunbeams between here and the camera
    float path = min(length(cameraPosition - vWorld), 14.0);
    float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float beam = 0.0;
    for (int i = 0; i < 24; i++) beam += inSun(vWorld + view * path * (float(i) + jitter) / 24.0, 0.06);
    colour += SUN_COLOUR * beam / 24.0 * path * 0.00035;

    // the tone curve washes bright colours out; give it richer ones to start with
    float grey = dot(colour, vec3(0.2126, 0.7152, 0.0722));
    gl_FragColor = vec4(max(mix(vec3(grey), colour, 1.2), 0.0), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Made without its pictures, so the shader can be built while they are still loading.
export const createLibraryMaterial = () =>
  new ShaderMaterial({ uniforms: { uLight: { value: null }, uArt: { value: null } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: 2 });

export const paintLibrary = (material, lightImage, spineSheet, anisotropy) => {
  const light = new Texture(lightImage);
  light.colorSpace = SRGBColorSpace;
  light.generateMipmaps = false; // charts sit side by side: a mipmap would mix them
  light.minFilter = LinearFilter;
  light.needsUpdate = true;
  const art = new CanvasTexture(spineSheet);
  art.colorSpace = NoColorSpace;
  art.minFilter = LinearMipmapLinearFilter;
  art.anisotropy = anisotropy;
  material.uniforms.uLight.value = light;
  material.uniforms.uArt.value = art;
};
